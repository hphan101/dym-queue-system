const fs = require('node:fs');
const path = require('node:path');
const { PGlite } = require('@electric-sql/pglite');
const { pg_trgm: pgTrgm } = require('@electric-sql/pglite/contrib/pg_trgm');

// Every real migration, on top of the auth/storage pieces and default grants Supabase provides.
async function migratedDatabase() {
  const db = new PGlite({ extensions: { pg_trgm: pgTrgm } });
  await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; create schema storage;
    create table auth.users(id uuid primary key, email text);
    create table auth.sessions(id uuid primary key default gen_random_uuid(), user_id uuid);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.uid',true),'')::uuid $$;
    create function auth.role() returns text language sql stable as $$ select current_setting('request.role',true) $$;
    create function auth.jwt() returns jsonb language sql stable as $$ select '{}'::jsonb $$;
    create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
    create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text,owner uuid);
    alter table storage.objects enable row level security;
    create function storage.foldername(name text) returns text[] language sql immutable as $$ select string_to_array(name,'/') $$;
    grant usage on schema auth,storage to authenticated,service_role;
    grant select,insert,update,delete on storage.objects to authenticated;
    grant usage on schema public to anon, authenticated, service_role;
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
    alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
    create publication supabase_realtime;
    create function public.rls_auto_enable() returns event_trigger
      language plpgsql security definer as $$ begin null; end; $$;
    create event trigger test_enable_rls on ddl_command_end execute function public.rls_auto_enable();
  `);
  const directory = path.resolve(__dirname, '../../../supabase/migrations');
  for (const file of fs.readdirSync(directory).filter((name) => name.endsWith('.sql')).sort()) {
    if (file.includes('bootstrap_initial_admin')) continue;
    const sql = fs.readFileSync(path.join(directory, file), 'utf8').replace(/create extension if not exists pgcrypto;/gi, '');
    try { await db.exec(sql); } catch (error) { throw new Error(`${file}: ${error.message}`); }
  }
  return db;
}

module.exports = { migratedDatabase };
