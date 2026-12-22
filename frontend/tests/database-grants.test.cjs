const { test } = require('node:test');
const assert = require('node:assert/strict');
const { migratedDatabase } = require('./helpers/migrated-database.cjs');

test('visitors get no table access beyond the public display, and nobody signed in can truncate', async () => {
  const db = await migratedDatabase();
  try {
    const grants = async (sql) => (await db.query(sql)).rows.map((row) => row.name);
    assert.deepEqual(await grants(`select distinct table_name || ':' || privilege_type as name from information_schema.column_privileges
      where table_schema = 'public' and grantee = 'anon' order by 1`), ['branch_display_state:SELECT', 'branches:SELECT']);
    assert.deepEqual(await grants(`select table_name as name from information_schema.role_table_grants
      where table_schema = 'public' and grantee in ('anon', 'authenticated') and privilege_type = 'TRUNCATE'`), []);
    assert.deepEqual(await grants(`select relname as name from pg_class
      where relnamespace = 'public'::regnamespace and relkind in ('r', 'p') and not relrowsecurity`), []);
  } finally {
    await db.close();
  }
});

test('revoking staff sessions ends only that account and is not callable from the browser', async () => {
  const db = await migratedDatabase();
  try {
    const locked = '00000000-0000-4000-8000-000000000001';
    const other = '00000000-0000-4000-8000-000000000002';
    await db.query('insert into auth.sessions(user_id) values($1), ($1), ($2)', [locked, other]);
    await db.exec('set role authenticated');
    await assert.rejects(db.query('select public.revoke_staff_sessions($1)', [locked]), /permission denied/);
    await db.exec('set role service_role');
    await db.query('select public.revoke_staff_sessions($1)', [locked]);
    await db.exec('reset role');
    assert.deepEqual((await db.query('select user_id from auth.sessions')).rows, [{ user_id: other }]);
  } finally {
    await db.close();
  }
});
