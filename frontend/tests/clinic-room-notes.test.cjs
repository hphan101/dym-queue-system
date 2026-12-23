const { test } = require('node:test');
const assert = require('node:assert/strict');
const { getDefaultPermissions } = require('./helpers/staff-permissions.cjs');
const { migratedDatabase } = require('./helpers/migrated-database.cjs');

const user = '00000000-0000-4000-8000-000000000001';
const roomA = 'room:00000000-0000-4000-8000-00000000000a';
const roomB = 'override:00000000-0000-4000-8000-00000000000b';

test('clinic room notes are kept per room and day, and follow branch, permission and history rules', async () => {
  const db = await migratedDatabase();
  try {
    await db.query('insert into auth.users(id) values($1)', [user]);
    const grant = (clinic) => db.query(`insert into public.profiles(user_id,display_name,role,is_active,permissions)
      values($1,'Coordinator','receptionist',true,$2::jsonb) on conflict (user_id) do update set permissions=excluded.permissions`,
    [user, JSON.stringify({ ...getDefaultPermissions('none'), clinic })]);
    const asService = () => db.exec("reset role; select set_config('request.role','service_role',false)");
    const asStaff = () => db.exec(`select set_config('request.uid','${user}',false); select set_config('request.role','authenticated',false); set role authenticated`);
    await asService();
    await grant({ view: true, create: true, update: true, delete: false });
    await db.query("insert into public.staff_branch_access(user_id,branch_id) select $1,id from public.branches where code='q1'", [user]);
    const add = async (code, branch, offset, type = 'insite') => (await db.query(`insert into public.roster_schedules(schedule_type,branch_code,schedule_date,campaign_code,company_name)
      values($1,$2,current_date+$3::int,$4,'DYM') returning id`, [type, branch, offset, code])).rows[0].id;
    const today = await add('T', 'q1', 5), tomorrow = await add('M', 'q1', 6), past = await add('P', 'q1', -5);
    const otherBranch = await add('O', 'q7', 5), campaign = await add('C', 'q1', 5, 'onsite_exam');
    const save = (id, key, note) => db.query('select public.save_clinic_room_note($1,$2,$3)', [id, key, note]);
    const notes = async (id) => (await db.query('select room_notes from public.roster_schedules where id=$1', [id])).rows[0].room_notes;

    await asStaff();
    await save(today, roomA, '  Máy siêu âm hỏng\n');
    await save(today, roomB, 'Dùng tạm');
    assert.deepEqual(await notes(today), { [roomA]: 'Máy siêu âm hỏng', [roomB]: 'Dùng tạm' });
    assert.deepEqual(await notes(tomorrow), {});
    await save(today, roomA, ' ');
    assert.deepEqual(await notes(today), { [roomB]: 'Dùng tạm' });

    await assert.rejects(save(today, 'x', 'a'), /INVALID_ROOM_NOTE/);
    await assert.rejects(save(today, roomA, 'a'.repeat(501)), /INVALID_ROOM_NOTE/);
    await assert.rejects(save(past, roomA, 'a'), /ROSTER_HISTORY_LOCKED/);
    await assert.rejects(save(otherBranch, roomA, 'a'), /ACCESS_DENIED/);
    await assert.rejects(save(campaign, roomA, 'a'), /ACCESS_DENIED/);

    await asService();
    await grant({ view: true, create: false, update: false, delete: false });
    await asStaff();
    await assert.rejects(save(today, roomA, 'a'), /ACCESS_DENIED/);
    await db.exec('reset role; set role anon');
    await assert.rejects(save(today, roomA, 'a'), /permission denied/);
  } finally { await db.close(); }
});
