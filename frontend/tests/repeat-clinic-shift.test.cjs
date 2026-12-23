const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const { rosterPath } = require('./helpers/roster-modules.cjs');
const { getDefaultPermissions } = require('./helpers/staff-permissions.cjs');
const { migratedDatabase } = require('./helpers/migrated-database.cjs');

const user = '00000000-0000-4000-8000-000000000001';

function load(file, imports) {
  const api = {};
  const code = ts.transpileModule(fs.readFileSync(rosterPath(file), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  new Function('exports', 'require', code)(api, () => imports);
  return api;
}

test('repeat dates follow the chosen weekdays, stop at the chosen end and never include the opened day', () => {
  const { getRepeatDates, defaultRepeatRule, describeSkipped, toggleDay, toggleWeekday, getCalendarDays } = load('repeatDates.ts', {
    ...load('rosterService.ts', { supabase: {} }), formatDisplayDate: (date) => date.split('-').reverse().join('/') });
  assert.deepEqual(describeSkipped([{ date: '2027-01-05', reason: 'báo bận' }, { date: '2027-01-06', reason: 'đã có ca' }, { date: '2027-01-07', reason: 'báo bận' }]),
    ['báo bận: 05/01, 07/01', 'đã có ca: 06/01']);
  const rule = defaultRepeatRule('2026-12-23');
  assert.deepEqual([rule.mode, rule.until, getRepeatDates('2026-12-23', rule)], ['none', '2027-01-31', []]);
  assert.deepEqual(getRepeatDates('2026-12-23', { ...rule, mode: 'month' }),
    ['2026-12-24', '2026-12-25', '2026-12-26', '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31'], 'the clinic opens Monday to Saturday');
  assert.ok(defaultRepeatRule('2026-12-27').weekdays.includes(0), 'a Sunday shift repeats on Sundays');
  assert.deepEqual(getRepeatDates('2026-12-31', { ...rule, mode: 'month' }), []);
  assert.deepEqual(getRepeatDates('2026-12-23', { mode: 'date', until: '2027-01-04', weekdays: [1, 0], toggled: [] }), ['2026-12-27', '2026-12-28', '2027-01-03', '2027-01-04']);
  assert.deepEqual(getRepeatDates('2026-12-23', { mode: 'date', until: '2026-12-01', weekdays: [1], toggled: [] }), []);
  assert.equal(getRepeatDates('2026-12-23', { mode: 'date', until: '2028-01-01', weekdays: [0, 1, 2, 3, 4, 5, 6], toggled: [] }).length, 92);
  const month = { ...rule, mode: 'month' };
  const edited = toggleDay(toggleDay(month, '2026-12-25'), '2026-12-27'); // drop a Friday, add a Sunday
  assert.deepEqual(getRepeatDates('2026-12-23', edited), ['2026-12-24', '2026-12-26', '2026-12-27', '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31']);
  assert.deepEqual(toggleDay(edited, '2026-12-25').toggled, ['2026-12-27']);
  assert.deepEqual(getRepeatDates('2026-12-23', toggleWeekday(edited, 5)), ['2026-12-24', '2026-12-26', '2026-12-27', '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31']);
  const days = getCalendarDays('2026-12-23', '2027-01-03');
  assert.deepEqual([days.length, days[0], days.at(-1)], [14, '2026-12-21', '2027-01-03']);
  assert.equal(getCalendarDays('2026-12-23', '2026-12-31').length, 14);
});

test('repeating a shift skips busy days with a reason, previews without writing, and later shifts can be removed together', async () => {
  const db = await migratedDatabase();
  try {
    await db.query('insert into auth.users(id) values($1)', [user]);
    const grant = (clinic) => db.query(`insert into public.profiles(user_id,display_name,role,is_active,permissions)
      values($1,'Coordinator','receptionist',true,$2::jsonb) on conflict (user_id) do update set permissions=excluded.permissions`,
    [user, JSON.stringify({ ...getDefaultPermissions('none'), clinic })]);
    const asService = () => db.exec("reset role; select set_config('request.role','service_role',false)");
    const asStaff = () => db.exec(`select set_config('request.uid','${user}',false); select set_config('request.role','authenticated',false); set role authenticated`);
    await asService();
    await grant({ view: true, create: true, update: true, delete: true });
    await db.query("insert into public.staff_branch_access(user_id,branch_id) select $1,id from public.branches where code='q1'", [user]);
    const one = async (sql, args = []) => Object.values((await db.query(sql, args)).rows[0])[0];
    const d = []; for (let i = 0; i <= 8; i++) d.push(await one('select (current_date + 10 + $1::int)::text', [i]));
    const person = (code, active = true) => one("insert into public.medical_personnel(personnel_code,full_name,role_type,is_active) values($1,$1,'doctor',$2) returning id", [code, active]);
    const an = await person('AN'), binh = await person('BINH'), off = await person('OFF', false);
    const addRoom = (branch, name) => one('insert into public.clinic_rooms(branch_code,room_name) values($1,$2) returning id', [branch, name]);
    const room = await addRoom('q1', 'Phòng thử'), q7Room = await addRoom('q7', 'Phòng thử');
    await db.query('update public.clinic_rooms set inactive_from=$2 where id=$1', [room, d[7]]);
    await db.query("insert into public.roster_daily_room_overrides(schedule_date,branch_code,override_type,room_id) values($1,'q1','hide',$2)", [d[2], room]);
    await db.query('insert into public.roster_unavailability(personnel_id,unavailable_date,start_minute,end_minute) values($1,$2,0,1440)', [an, d[3]]);
    // Booked in another branch that this coordinator cannot see.
    const other = await one("insert into public.roster_schedules(schedule_type,branch_code,schedule_date,campaign_code,company_name) values('onsite_exam','q7',$1,'HC','DYM') returning id", [d[4]]);
    await db.query("insert into public.roster_assignments(schedule_id,position_label,personnel_id,shift_period) values($1,'Khám','" + an + "','AM')", [other]);

    await asStaff();
    const repeat = (dates, preview = false, who = an, where = room, branch = 'q1', rate = 800) =>
      one('select public.repeat_clinic_shift($1,$2,$3,420,900,$4,$5::date[],$6)', [branch, where, who, rate, dates, preview]);
    const shifts = () => one("select count(*)::int from public.roster_assignments a join public.roster_schedules s on s.id=a.schedule_id where s.schedule_type='insite'");
    const expected = {
      added: [d[1], d[5], d[6]],
      skipped: [
        { date: d[2], reason: 'phòng không mở' }, { date: d[3], reason: 'báo bận hoặc nghỉ' },
        { date: d[4], reason: 'đã có ca trùng giờ' }, { date: d[7], reason: 'phòng không mở' },
      ],
    };
    const days = [d[7], d[6], d[5], d[4], d[3], d[2], d[1], d[1]];
    assert.deepEqual(await repeat(days, true), expected);
    assert.equal(await shifts(), 0);
    assert.equal(await one("select count(*)::int from public.roster_schedules where schedule_type='insite'"), 0, 'a preview leaves no empty day behind');
    assert.deepEqual(await repeat(days), expected);
    assert.deepEqual((await repeat(days)).added, [], 'repeating again adds nothing twice');
    assert.deepEqual((await db.query('select distinct start_minute,end_minute,base_cost_snapshot::int as cost,allowance_cost::int as extra,note from public.roster_assignments where room_id=$1', [room])).rows,
      [{ start_minute: 420, end_minute: 900, cost: 800, extra: 0, note: '' }]);
    assert.deepEqual((await repeat([d[1]], false, binh)).added, [d[1]], 'a room can hold more than one person');

    await assert.rejects(repeat([d[1]], false, off), /không còn hoạt động/);
    await assert.rejects(repeat([]), /tối đa 3 tháng/);
    await assert.rejects(repeat([d[1]], false, an, q7Room), /Không tìm thấy phòng/);
    await assert.rejects(repeat([d[8]], false, binh, q7Room, 'q7'));

    const id = await one('select a.id from public.roster_assignments a join public.roster_schedules s on s.id=a.schedule_id where a.personnel_id=$1 and s.schedule_date=$2', [an, d[5]]);
    const removeFrom = (preview) => one('select public.delete_clinic_shift_from($1,$2)', [id, preview]);
    assert.equal(await removeFrom(true), 2);
    assert.equal(await shifts(), 4);

    await asService(); await grant({ view: true, create: false, update: true, delete: false }); await asStaff();
    await assert.rejects(removeFrom(false), /ACCESS_DENIED|PERMISSION/i);
    await assert.rejects(repeat([d[5]], false, binh));
    await asService(); await grant({ view: true, create: true, update: true, delete: true }); await asStaff();
    assert.equal(await removeFrom(false), 2);
    assert.deepEqual((await db.query('select a.personnel_id from public.roster_assignments a where a.room_id=$1 order by 1', [room])).rows.map((r) => r.personnel_id).sort(), [an, binh].sort());

    await db.exec('reset role; set role anon');
    await assert.rejects(repeat([d[1]]), /permission denied/);
  } finally { await db.close(); }
});
