const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

function load(relative, modules) {
  const file = path.resolve(__dirname, '../src', relative);
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const exports = {};
  new Function('exports', 'require', code)(exports, (name) => modules[Object.keys(modules).find((key) => name.endsWith(key))] ?? {});
  return exports;
}

test('staff change their own password only after proving the current one', async () => {
  const calls = [];
  const auth = {
    getUser: async () => ({ data: { user: { email: 'an@accounts.dym.internal' } }, error: null }),
    signInWithPassword: async (input) => { calls.push(['signIn', input]); return { error: input.password === 'old-pass' ? null : { message: 'invalid' } }; },
    updateUser: async (input) => { calls.push(['update', input]); return { error: null }; },
  };
  const { changeOwnPassword } = load('features/admin/shared/adminIdentity.ts', { supabaseClient: { supabase: { auth } }, passwordPolicy: load('lib/passwordPolicy.ts', {}) });
  await assert.rejects(changeOwnPassword('wrong', 'new-pass'), /hiện tại không đúng/);
  assert.deepEqual(calls.map(([name]) => name), ['signIn']);
  await assert.rejects(changeOwnPassword('old-pass', '1234567'), /8 đến 72/);
  await assert.rejects(changeOwnPassword('old-pass', 'old-pass'), /khác mật khẩu hiện tại/);
  await changeOwnPassword('old-pass', 'new-pass');
  assert.deepEqual(calls.slice(1), [
    ['signIn', { email: 'an@accounts.dym.internal', password: 'old-pass' }],
    ['update', { password: 'new-pass' }],
  ]);
});

test('idle admin tabs sign out locally after 30 minutes unless another tab was active', () => {
  let now = 0;
  let tick;
  const storage = new Map();
  const signOuts = [];
  const listeners = new Map();
  const realNow = Date.now;
  Date.now = () => now;
  global.window = {
    localStorage: { getItem: (key) => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) },
    sessionStorage: { setItem: (key, value) => storage.set(`session:${key}`, value) },
    addEventListener: (name, fn) => listeners.set(name, fn),
    removeEventListener: (name) => listeners.delete(name),
    setInterval: (fn) => { tick = fn; return 1; },
    clearInterval: () => {},
  };
  try {
    const { useIdleSignOut } = load('features/admin/shell/useIdleSignOut.ts', {
      react: { useEffect: (fn) => fn() },
      adminIdentity: { signOutAdminSession: async (scope) => signOuts.push(scope) },
    });
    useIdleSignOut();
    now = 29 * 60_000; tick();
    assert.deepEqual(signOuts, []);
    storage.set('dym-admin-last-activity', String(25 * 60_000)); // another tab was used
    now = 31 * 60_000; tick();
    assert.deepEqual(signOuts, []);
    assert.equal(storage.get('session:dym-admin-idle-signed-out'), undefined);
    listeners.get('keydown')();
    now = 31 * 60_000 + 30 * 60_000; tick();
    assert.deepEqual(signOuts, ['local']);
    assert.equal(storage.get('session:dym-admin-idle-signed-out'), '1');
  } finally {
    Date.now = realNow;
    delete global.window;
  }
});

test('audit log rows show staff names, queue numbers and readable actions', () => {
  const { formatAuditLog } = load('features/admin/accounts/auditLogApi.ts', { supabaseClient: {} });
  const names = new Map([['actor', 'Lan'], ['target', 'Minh']]);
  const branches = new Map([['b1', 'q1']]);
  const base = { id: 1, created_at: '2026-12-15T02:00:00Z', actor_id: 'actor', entity_id: null, branch_id: 'b1', metadata: {} };
  assert.deepEqual(formatAuditLog({ ...base, action: 'staff.password_reset', entity_type: 'profile', entity_id: 'target' }, names, branches),
    { id: 1, createdAt: base.created_at, actor: 'Lan', action: 'Đặt lại mật khẩu', branch: 'Q1', target: 'Minh' });
  const call = formatAuditLog({ ...base, action: 'queue.called_next', entity_type: 'registration', metadata: { queue_number: 12 } }, names, branches);
  assert.equal(call.target, 'Số 012');
  const deleted = formatAuditLog({ ...base, actor_id: 'gone', branch_id: null, action: 'staff.deleted', entity_type: 'profile', entity_id: 'x', metadata: { display_name: 'Cũ' } }, names, branches);
  assert.deepEqual([deleted.actor, deleted.branch, deleted.target], ['Tài khoản đã xóa', '—', 'Cũ']);
  assert.equal(formatAuditLog({ ...base, actor_id: null, action: 'staff.created', entity_type: 'x' }, names, branches).actor, 'Hệ thống');
  assert.equal(formatAuditLog({ ...base, action: 'future.action', entity_type: 'x' }, names, branches).action, 'future.action');
});

test('audit logs page by id within a Vietnam-time date range', async () => {
  const calls = [];
  const query = new Proxy({}, {
    get: (_, name) => name === 'then'
      ? (resolve) => resolve({ data: Array.from({ length: 100 }, (_, i) => ({ id: 500 - i })), error: null })
      : (...args) => { calls.push([name, ...args]); return query; },
  });
  const branches = { select: async () => ({ data: [{ id: 'b1', code: 'q1' }] }) };
  const supabase = { from: (table) => (table === 'audit_logs' ? query : branches) };
  const { fetchAuditLogs } = load('features/admin/accounts/auditLogApi.ts', { supabaseClient: { supabase } });
  const page = await fetchAuditLogs({ category: 'staff', from: '2026-12-01', to: '2026-12-15' }, 401);
  assert.equal(page.hasMore, true);
  assert.equal(page.branchCodes.get('b1'), 'q1');
  assert.deepEqual(calls.filter(([name]) => name !== 'select'), [
    ['order', 'id', { ascending: false }],
    ['limit', 100],
    ['like', 'action', 'staff.%'],
    ['gte', 'created_at', '2026-11-30T17:00:00.000Z'],
    ['lt', 'created_at', '2026-12-15T17:00:00.000Z'],
    ['lt', 'id', 401],
  ]);
});
