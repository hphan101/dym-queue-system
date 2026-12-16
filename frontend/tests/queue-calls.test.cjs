const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { PGlite } = require('@electric-sql/pglite');
const { pg_trgm: pgTrgm } = require('@electric-sql/pglite/contrib/pg_trgm');
const { getDefaultPermissions } = require('./helpers/staff-permissions.cjs');

async function migratedDatabase() {
  const db = new PGlite({ extensions: { pg_trgm: pgTrgm } });
  await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; create schema storage;
    create table auth.users(id uuid primary key, email text);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.uid',true),'')::uuid $$;
    create function auth.role() returns text language sql stable as $$ select current_setting('request.role',true) $$;
    create function auth.jwt() returns jsonb language sql stable as $$ select '{}'::jsonb $$;
    create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
    create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text,owner uuid);
    alter table storage.objects enable row level security;
    create function storage.foldername(name text) returns text[] language sql immutable as $$ select string_to_array(name,'/') $$;
    grant usage on schema auth,storage to authenticated,service_role;
    grant select,insert,update,delete on storage.objects to authenticated;
    create publication supabase_realtime;
    create function public.rls_auto_enable() returns event_trigger
      language plpgsql security definer as $$ begin null; end; $$;
    create event trigger test_enable_rls on ddl_command_end execute function public.rls_auto_enable();
  `);
  const directory = path.resolve(__dirname, '../../supabase/migrations');
  for (const file of fs.readdirSync(directory).filter((name) => name.endsWith('.sql')).sort()) {
    if (file.includes('bootstrap_initial_admin')) continue;
    const sql = fs.readFileSync(path.join(directory, file), 'utf8').replace(/create extension if not exists pgcrypto;/gi, '');
    try { await db.exec(sql); } catch (error) { throw new Error(`${file}: ${error.message}`); }
  }
  return db;
}

test('call next, recall and return to waiting follow queue order, today and permissions', async () => {
  const db = await migratedDatabase();
  try {
    const caller = '00000000-0000-4000-8000-000000000001';
    const viewer = '00000000-0000-4000-8000-000000000002';
    // The viewer may look at reception but not call numbers.
    const viewOnly = getDefaultPermissions('none');
    viewOnly.reception.view = true;
    for (const [id, permissions] of [[caller, null], [viewer, viewOnly]]) {
      await db.query('insert into auth.users(id) values($1)', [id]);
      await db.query(`insert into public.profiles(user_id,display_name,role,is_active,permissions)
        values($1,'Lễ tân','receptionist',true,$2::jsonb)`, [id, permissions && JSON.stringify(permissions)]);
      await db.query(`insert into public.staff_branch_access(user_id,branch_id) select $1,id from public.branches where code='q1'`, [id]);
    }
    for (const [index, document] of ['001200123451', '001200123452', '001200123453'].entries()) {
      await db.query(`select * from public.issue_registration('q1', 'Khách thử', '2000-01-01', 'Nam', '0901234567', $1, '',
        'Hà Nội', 'Cầu Giấy', '123 Đường A', $2, 600, '{}'::jsonb)`, [document, String(index).repeat(64)]);
    }
    const { rows: [definition] } = await db.query(`select prosrc from pg_proc where proname = 'call_next_queue'`);
    assert.doesNotMatch(definition.prosrc, /skip locked/i);
    assert.match(definition.prosrc, /require_permission\('reception','update'\)/);

    const as = (user) => db.exec(`reset role; select set_config('request.uid','${user}',false);
      select set_config('request.role','authenticated',false); set role authenticated;`);
    const callNext = async () => (await db.query(`select * from public.call_next_queue('q1')`)).rows[0];
    const recall = async () => (await db.query(`select * from public.recall_current_queue('q1')`)).rows[0];

    await as(viewer);
    await assert.rejects(callNext(), /PERMISSION_DENIED/);
    await assert.rejects(recall(), /PERMISSION_DENIED/);

    await as(caller);
    const first = await callNext();
    assert.equal(first.queue_number, '0001');
    assert.equal((await recall()).queue_number, '0001');
    await as(viewer);
    await assert.rejects(db.query(`select * from public.return_called_queue_to_waiting('q1', $1)`, [first.registration_id]), /PERMISSION_DENIED/);
    await as(caller);
    await db.query(`select * from public.return_called_queue_to_waiting('q1', $1)`, [first.registration_id]);
    assert.equal((await callNext()).queue_number, '0001');
    assert.equal((await callNext()).queue_number, '0002');

    // Recall must not read out a number left on the display from an earlier day.
    await db.exec(`reset role; update public.branch_display_state set queue_date = queue_date - 1`);
    await as(caller);
    assert.equal(await recall(), undefined);

    // Deleting the staff account keeps the call history without a caller.
    await db.exec('reset role');
    const before = (await db.query('select count(*)::int as n from public.queue_calls')).rows[0].n;
    await db.query('delete from auth.users where id = $1', [caller]);
    assert.deepEqual((await db.query('select count(*)::int as n, count(called_by)::int as callers from public.queue_calls')).rows[0],
      { n: before, callers: 0 });
  } finally {
    await db.close();
  }
});

test('a retry after a lost response gets its receipt back even once the session expired', async () => {
  const db = await migratedDatabase();
  try {
    const [used, unused] = ['a'.repeat(64), 'd'.repeat(64)];
    await db.query(`insert into public.registration_access_sessions(token_hash, branch_id, expires_at)
      select token, id, now() + interval '20 minutes' from public.branches cross join unnest($1::text[]) as tokens(token)
      where code = 'q1'`, [[used, unused]]);
    const issue = (session, request) => db.query(`select * from public.issue_registration_with_session(
      $1, $2, 'q1', 'Khách thử', '2000-01-01', 'Nam', '0901234567', '001200123451', '', 'Hà Nội', 'Cầu Giấy',
      '123 Đường A', repeat('c', 64), 600, '{}'::jsonb)`, [session, request]);
    const receipt = (await issue(used, 'b'.repeat(64))).rows[0];
    await db.exec(`update public.registration_access_sessions set expires_at = now() - interval '1 second'`);
    assert.deepEqual((await issue(used, 'b'.repeat(64))).rows[0], receipt);
    await assert.rejects(issue(used, 'e'.repeat(64)), /REGISTRATION_SESSION_USED/);
    await assert.rejects(issue(unused, 'b'.repeat(64)), /REGISTRATION_SESSION_EXPIRED/);
  } finally {
    await db.close();
  }
});
