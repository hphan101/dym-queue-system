const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const { PGlite } = require('@electric-sql/pglite');

function loadService(rpc) {
  const file = path.resolve(__dirname, '../src/features/admin/registrations/receptionNotes.ts');
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
  const exports = {};
  new Function('exports', 'require', code)(exports, () => ({ supabase: { rpc } }));
  return exports;
}

test('notes save only after server confirmation, retain leading zeroes and surface failures/conflicts', async () => {
  let resolve, args;
  const service = loadService((name, input) => {
    assert.equal(name, 'update_registration_reception_note'); args = input;
    return new Promise((done) => { resolve = done; });
  });
  const request = service.saveReceptionNote('patient', ' 0012\nĐoàn ABC ', 'old');
  assert.equal(args.p_note, '0012\nĐoàn ABC');
  assert.equal(args.p_expected_note, 'old');
  resolve({ data: '0012\nĐoàn ABC', error: null });
  assert.equal(await request, '0012\nĐoàn ABC');
  await assert.rejects(service.saveReceptionNote('patient', 'x'.repeat(501), ''));
  await assert.rejects(loadService(async () => ({ error: { message: 'offline' } })).saveReceptionNote('patient', 'draft', ''), /Chưa lưu/);
  const conflictService = loadService(async () => ({ error: { code: 'PT409', message: 'NOTE_CHANGED' } }));
  await assert.rejects(conflictService.saveReceptionNote('patient', 'draft', ''), conflictService.ReceptionNoteConflictError);
  await assert.rejects(loadService(async () => ({ data: null, error: null })).saveReceptionNote('patient', 'draft', ''), /Chưa xác nhận/);
});

function loadNoteCell(saveReceptionNote, onRefreshNote, service = loadService(() => {}), setReceptionNoteLock = async () => 'old') {
  const source = fs.readFileSync(path.resolve(__dirname, '../src/features/admin/registrations/ReceptionNoteCell.tsx'), 'utf8');
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  const states = []; let index = 0;
  const mocks = {
    '@/features/admin/shared/useStaffPermissions': { useStaffPermissions: () => ({ can: () => true }) },
    react: {
      useRef(initial) { return states[index++] ??= { current: initial }; },
      useEffect() {}, useCallback: (fn) => fn,
      useState(initial) { const slot = index++; if (!(slot in states)) states[slot] = initial; return [states[slot], (value) => { states[slot] = value; }]; },
    },
    'react/jsx-runtime': require('react/jsx-runtime'),
    '@/components/ui/alert': { Alert: 'Alert', AlertDescription: 'AlertDescription' },
    'lucide-react': { Pencil: 'Pencil', Lock: 'Lock' }, '@/components/ui/button': { Button: 'Button' },
    './receptionNotes': { ...service, saveReceptionNote, setReceptionNoteLock },
  };
  const exports = {};
  new Function('exports', 'require', code)(exports, (name) => mocks[name]);
  let saved = 'old';
  const render = (locked = false) => {
    index = 0;
    return exports.ReceptionNoteCell({ id: 'patient', name: 'Test', value: saved, locked, onSaved: (value) => { saved = value; }, onRefreshNote });
  };
  return { render, value: () => saved };
}

async function openNote(render) {
  render().props.children[0].props.onClick();
  await new Promise(setImmediate);
}

function findButton(node, label) {
  if (Array.isArray(node)) return node.map((child) => findButton(child, label)).find(Boolean);
  if (node?.type === 'Button' && node.props.children === label) return node;
  if (node?.props) return findButton(node.props.children, label);
}

test('leaving a note saves once; failed saves preserve the draft for retry; unchanged notes do not write', async () => {
  let finish, requests = 0;
  const { render, value } = loadNoteCell(async () => {
    requests++;
    return new Promise((resolve, reject) => { finish = { resolve, reject }; });
  });
  await openNote(render);
  assert.equal(render().props.children[0].type, 'textarea');
  render().props.children[0].props.onBlur();
  assert.equal(requests, 0);
  await new Promise(setImmediate);
  await openNote(render);
  render().props.children[0].props.onChange({ target: { value: '0012' } });
  const field = render().props.children[0];
  field.props.onBlur(); field.props.onBlur();
  assert.equal(requests, 1);
  finish.reject(new Error('offline'));
  await new Promise(setImmediate);
  assert.equal(render().props.children[0].props.value, '0012');
  assert.equal(value(), 'old');
  render().props.children[0].props.onBlur();
  assert.equal(requests, 2);
  finish.resolve('0012');
  await new Promise(setImmediate);
  assert.equal(value(), '0012');
  assert.equal(render().props.children[0].type, 'button');
});

test('conflicts load the newest note and require an explicit save against that version', async () => {
  const attempts = [];
  let refreshes = 0;
  const service = loadService(async (name, args) => {
    assert.equal(name, 'update_registration_reception_note');
    assert.match(args.p_lock_token, /^[a-f0-9]{32}$/);
    attempts.push(args);
    if (args.p_expected_note !== 'newer again') return { error: { message: 'NOTE_CHANGED' } };
    return { data: args.p_note, error: null };
  });
  const { render, value } = loadNoteCell(service.saveReceptionNote, async () => ++refreshes === 1 ? 'newer' : 'newer again', service);
  await openNote(render);
  render().props.children[0].props.onChange({ target: { value: 'my draft' } });
  render().props.children[0].props.onBlur();
  await new Promise(setImmediate);
  assert.equal(refreshes, 1);
  assert.equal(render().props.children[0].props.value, 'my draft');
  assert.match(JSON.stringify(render()), /newer/);
  render().props.children[0].props.onBlur();
  assert.equal(attempts.length, 1);
  findButton(render(), 'Lưu bản đang nhập').props.onClick();
  await new Promise(setImmediate);
  assert.equal(refreshes, 2);
  assert.equal(attempts[1].p_expected_note, 'newer');
  assert.equal(render().props.children[0].props.value, 'my draft');
  findButton(render(), 'Lưu bản đang nhập').props.onClick();
  await new Promise(setImmediate);
  assert.equal(attempts[2].p_expected_note, 'newer again');
  assert.equal(value(), 'my draft');
  assert.equal(render().props.children[0].type, 'button');
});

test('note editor waits for a confirmed lock, uses the latest saved value and releases after leaving', async () => {
  const actions = [];
  const { render } = loadNoteCell(async () => assert.fail('unchanged note should not save'), undefined, undefined,
    async (_id, token, action) => {
      actions.push({ token, action });
      return actions.length === 2 ? 'latest' : null;
    });
  assert.equal(render(true).props.children[0].props.disabled, true);
  assert.match(JSON.stringify(render(true)), /Đang được sửa/);
  await openNote(render);
  assert.equal(render().props.children[0].type, 'button');
  assert.match(JSON.stringify(render()), /đang được sửa trên máy khác/);
  await openNote(render);
  const field = render().props.children[0];
  assert.equal(field.props.value, 'latest');
  field.props.onBlur();
  await new Promise(setImmediate);
  assert.deepEqual(actions.map(({ action }) => action), ['acquire', 'acquire', 'release']);
  assert.equal(actions[2].token, actions[1].token);
});

test('an expired lock disables editing and keeps the draft while reopening the same note', async () => {
  const tokens = [];
  const service = loadService(async () => ({ error: { message: 'NOTE_LOCK_REQUIRED' } }));
  const { render } = loadNoteCell(service.saveReceptionNote, undefined, service,
    async (_id, token) => { tokens.push(token); return 'old'; });
  await openNote(render);
  render().props.children[0].props.onChange({ target: { value: 'draft after disconnect' } });
  render().props.children[0].props.onBlur();
  await new Promise(setImmediate);

  assert.equal(render().props.children[0].props.disabled, true);
  findButton(render(), 'Mở lại ghi chú').props.onClick();
  await new Promise(setImmediate);
  assert.equal(render().props.children[0].props.disabled, false);
  assert.equal(render().props.children[0].props.value, 'draft after disconnect');
  assert.deepEqual(tokens, [tokens[0], tokens[0]]);
});

test('database notes enforce branch access, bound length, reject stale writes and preserve medical/print data', async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon; create role authenticated;
      create schema auth;
      create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
      create type public.registration_state as enum('active','completed','cancelled');
      create table branches(id uuid primary key, code text, is_active boolean default true);
      create table test_access(user_id uuid, branch_id uuid, active boolean default true);
      create function public.can_access_branch(target uuid) returns boolean language sql as $$ select exists(select 1 from public.test_access where user_id=auth.uid() and branch_id=target and active) $$;
      create function public.require_permission(text, text) returns void language plpgsql as $$
      begin if current_setting('test.deny_edit', true) = 'true' then raise exception 'PERMISSION_DENIED' using errcode = '42501'; end if; end $$;
      create table registrations(id uuid primary key, branch_id uuid, queue_date date, queue_number int, registered_at timestamptz, full_name text, birth_date date, gender text, phone_number text, identity_document text, company_name text, province text, ward text, address_detail text, state registration_state, first_called_at timestamptz, last_called_at timestamptz, tt25_data jsonb, updated_at timestamptz);
      create table audit_logs(branch_id uuid, actor_id uuid, action text, entity_type text, entity_id uuid);
      create function public.get_registration_details(text,date) returns void language sql as $$ select $$;
      insert into branches values('00000000-0000-0000-0000-000000000001','q1',true),('00000000-0000-0000-0000-000000000002','q7',true);
      insert into test_access values('00000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-000000000001',true);
      insert into registrations(id,branch_id,queue_date,queue_number,tt25_data) values('00000000-0000-0000-0000-000000000004','00000000-0000-0000-0000-000000000001','2026-11-08',1,'{"printedConsent":true,"medicalHistory":{"test":true}}');
    `);
    await db.exec(fs.readFileSync(path.resolve(__dirname, '../../supabase/migrations/20261108090000_add_reception_notes.sql'), 'utf8'));
    await db.exec(fs.readFileSync(path.resolve(__dirname, '../../supabase/migrations/20261201120000_lock_registration_reception_notes.sql'), 'utf8'));
    await db.exec(fs.readFileSync(path.resolve(__dirname, '../../supabase/migrations/20261215090000_stop_reception_note_conflict_retries.sql'), 'utf8'));
    const patient = '00000000-0000-0000-0000-000000000004';
    const branch = '00000000-0000-0000-0000-000000000001';
    const editor = '00000000-0000-0000-0000-000000000003';
    const otherEditor = '00000000-0000-0000-0000-000000000005';
    const firstToken = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
    const otherToken = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
    const setUser = (id) => db.query("select set_config('test.uid',$1,false)", [id]);
    const lock = async (token, action = 'acquire') => (await db.query('select public.set_registration_note_lock($1,$2,$3) as note', [patient, token, action])).rows[0].note;
    const list = async (branchId = branch, date = '2026-11-08') => (await db.query('select public.get_registration_note_locks($1,$2) as id', [branchId, date])).rows.map(({ id }) => id);
    const save = (note, expected, token) => token
      ? db.query('select public.update_registration_reception_note($1,$2,$3,$4) as note', [patient, note, expected, token])
      : db.query('select public.update_registration_reception_note($1,$2,$3) as note', [patient, note, expected]);
    assert.equal((await db.query("select has_function_privilege('anon','public.update_registration_reception_note(uuid,text,text,uuid)','EXECUTE') as allowed")).rows[0].allowed, false);
    assert.equal((await db.query("select has_table_privilege('authenticated','public.registration_note_locks','SELECT') as allowed")).rows[0].allowed, false);
    await assert.rejects(save('unauthenticated', ''), /AUTH_REQUIRED/);
    await assert.rejects(lock(firstToken), /AUTH_REQUIRED/);
    await setUser(editor);
    assert.equal(await lock(firstToken), '');
    assert.deepEqual(await list(), [patient]);
    assert.deepEqual(await list(branch, '2026-11-09'), []);
    assert.equal(await lock(otherToken), null); // Same account, different tab or device.
    await lock(otherToken, 'release');
    assert.deepEqual(await list(), [patient]);
    await assert.rejects(save('legacy writer', ''), /NOTE_LOCK_REQUIRED/);
    await assert.rejects(save('wrong lock', '', otherToken), /NOTE_LOCK_REQUIRED/);
    await setUser(otherEditor);
    await assert.rejects(lock(otherToken), /ACCESS_DENIED/);
    await assert.rejects(list(), /ACCESS_DENIED/);
    await db.query('insert into test_access values ($1,$2,true)', [otherEditor, branch]);
    await db.exec("set test.deny_edit = 'true'");
    await assert.rejects(lock(otherToken), /PERMISSION_DENIED/);
    await db.exec("set test.deny_edit = 'false'");
    assert.equal(await lock(otherToken), null);
    await setUser(editor);
    assert.equal(await lock(firstToken, 'renew'), '');
    assert.equal((await save(' 0012 ', '', firstToken)).rows[0].note, '0012');
    assert.equal((await save('0012', '', firstToken)).rows[0].note, '0012'); // lost-response retry
    await assert.rejects(save('stale editor', '', firstToken), { code: 'PT409', message: 'NOTE_CHANGED' });
    await lock(firstToken, 'release');
    assert.equal(await lock(firstToken, 'renew'), null);
    assert.deepEqual(await list(), []);
    assert.equal(await lock(firstToken), '0012');
    await db.exec("update registration_note_locks set expires_at = now() - interval '1 second'");
    assert.deepEqual(await list(), []);
    assert.equal(await lock(firstToken, 'renew'), null);
    await setUser(otherEditor);
    assert.equal(await lock(otherToken), '0012');
    await setUser(editor);
    await lock(firstToken, 'release'); // A late release must not remove the new owner's lock.
    await assert.rejects(save('expired writer', '0012', firstToken), /NOTE_LOCK_REQUIRED/);
    await setUser(otherEditor);
    await lock(otherToken, 'release');
    await setUser(editor);
    await assert.rejects(save('stale', ''), { code: 'PT409', message: 'NOTE_CHANGED' });
    await assert.rejects(save('x'.repeat(501), '0012'), /NOTE_TOO_LONG/);
    const details = await db.query("select * from public.get_registration_details('q1','2026-11-08')");
    assert.equal(details.rows[0].reception_note, '0012');
    assert.equal(details.rows[0].tt25_data.printedConsent, true);
    assert.deepEqual(details.rows[0].tt25_data.medicalHistory, { test: true });
    await assert.rejects(db.query("select * from public.get_registration_details('q7','2026-11-08')"), /ACCESS_DENIED/);
    await db.exec('update test_access set active=false');
    await assert.rejects(save('revoked', '0012'), /ACCESS_DENIED/);
    await db.exec('update test_access set active=true');
    assert.equal((await save('', '0012')).rows[0].note, '');
    assert.equal((await db.query('select count(*)::int as count from audit_logs')).rows[0].count, 2);
  } finally { await db.close(); }
});
