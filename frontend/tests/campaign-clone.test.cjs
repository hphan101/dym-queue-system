const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const { rosterPath, rosterImport } = require('./helpers/roster-modules.cjs');
const { getDefaultPermissions } = require('./helpers/staff-permissions.cjs');
const { migratedDatabase } = require('./helpers/migrated-database.cjs');

const user = '00000000-0000-4000-8000-000000000001';

test('cloning, moving and staffing campaigns never double-books a person', async () => {
  const db = await migratedDatabase();
  try {
    await db.query('insert into auth.users(id) values($1)', [user]);
    const grant = (onsite) => db.query(`insert into public.profiles(user_id,display_name,role,is_active,permissions)
      values($1,'Coordinator','receptionist',true,$2::jsonb) on conflict (user_id) do update set permissions=excluded.permissions`,
    [user, JSON.stringify({ ...getDefaultPermissions('none'), onsite })]);
    await db.exec("select set_config('request.role','service_role',false)");
    await grant({ view: true, create: true, update: true, delete: true });
    await db.query("insert into public.staff_branch_access(user_id,branch_id) select $1,id from public.branches where code='q1'", [user]);
    const { rows: people } = await db.query(`insert into public.medical_personnel(personnel_code,full_name,role_type,is_active)
      values('A','An','doctor',true),('B','Bình','nurse',true),('C','Chi','nurse',true),('D','Dũng','nurse',false) returning id`);
    const [an, binh, chi, dung] = people.map((row) => row.id);
    await db.query('insert into public.roster_unavailability(personnel_id,unavailable_date,start_minute,end_minute) values($1,current_date+12,0,1440)', [chi]);
    const { rows: [{ day, moved }] } = await db.query('select (current_date+12)::text as day, (current_date+13)::text as moved');
    await db.exec(`select set_config('request.uid','${user}',false); select set_config('request.role','authenticated',false); set role authenticated;`);

    const schedule = (code, date) => ({ schedule_type: 'onsite_exam', branch_code: 'q1', schedule_date: date, campaign_code: code, company_name: 'DYM', position_list: ['Khám Nội'], default_allowance: 100 });
    const staff = (id, shift = 'FULL') => ({ position_label: 'Khám Nội', personnel_id: id, shift_period: shift, start_minute: null, end_minute: null, day_rate_snapshot: null, base_cost_snapshot: 500, allowance_cost: 100, note: '', sort_order: 10 });
    const clone = async (code, date, list) => (await db.query('select public.create_onsite_with_assignments($1::jsonb,$2::jsonb) as result',
      [JSON.stringify(schedule(code, date)), JSON.stringify(list)])).rows[0].result;

    const first = await clone('FIRST', day, [staff(an, 'AM')]);
    assert.deepEqual([first.insertedAssignments.length, first.skippedNames], [1, []]);
    assert.equal(first.insertedAssignments[0].total_cost, 600);
    assert.deepEqual(first.schedule.position_list, ['Khám Nội']);

    // An is booked that morning, Chi declared a day off, Dũng is inactive.
    const second = await clone('SECOND', day, [an, binh, chi, dung].map((id) => staff(id)));
    assert.deepEqual(second.insertedAssignments.map((row) => row.personnel_id), [binh]);
    assert.deepEqual(second.skippedNames.sort(), ['An', 'Chi', 'Dũng']);

    const third = await clone('THIRD', moved, [staff(an, 'PM')]);
    const move = (id, date) => db.query('update public.roster_schedules set schedule_date=$2 where id=$1', [id, date]);
    await move(third.schedule.id, day); // morning + afternoon do not overlap
    await move(third.schedule.id, moved);
    await db.query("update public.roster_assignments set shift_period='FULL' where schedule_id=$1", [third.schedule.id]);
    await assert.rejects(move(third.schedule.id, day), /An đã được xếp/);

    // Any other failure must leave no empty campaign behind.
    await assert.rejects(clone('BROKEN', moved, [{ ...staff(binh), shift_period: 'BAD' }]));
    assert.equal((await db.query("select 1 from public.roster_schedules where campaign_code='BROKEN'")).rows.length, 0);

    await db.exec('reset role');
    await db.exec("select set_config('request.role','service_role',false)");
    await grant({ view: true, create: false, update: false, delete: false });
    await db.exec("select set_config('request.role','authenticated',false); set role authenticated;");
    await assert.rejects(clone('DENIED', moved, []));
    await db.exec('reset role; set role anon;');
    await assert.rejects(clone('ANON', moved, []), /permission denied/);
  } finally { await db.close(); }
});

test('renaming a position to an existing name is refused before anything is written', async () => {
  const api = {};
  const code = ts.transpileModule(fs.readFileSync(rosterPath('rosterService.ts'), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  new Function('exports', 'require', code)(api, (name) => rosterImport(name) === './doctorSpecialties'
    ? {} : { supabase: { from() { throw new Error('unexpected write'); } } });
  await assert.rejects(api.renameCampaignPosition('id', 'Lễ tân', 'khám nội', ['Lễ tân', 'Khám Nội']), /đã có trong đoàn/);
  // Changing only the letter case of the same position is still a rename.
  await assert.rejects(api.renameCampaignPosition('id', 'Lễ tân', 'LỄ TÂN', ['Lễ tân']), /unexpected write/);
});

test('staff can read the full-time flag, and full-time people never carry a day rate', async () => {
  const db = await migratedDatabase();
  try {
    await db.exec("select set_config('request.role','service_role',false)");
    await db.query("insert into public.medical_personnel(personnel_code,full_name,role_type,is_full_time) values('FT','Full','nurse',true)");
    await assert.rejects(db.query("update public.medical_personnel set fixed_cost=1 where personnel_code='FT'"), { code: '23514' });
    await db.exec('set role authenticated');
    await db.query('select is_full_time from public.medical_personnel');
  } finally { await db.close(); }
});
