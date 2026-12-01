const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const ts = require('typescript');

const source = fs.readFileSync(path.join(__dirname, '../src/features/admin/shared/queueRealtime.ts'), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } });
const exportsFromModule = {};
new Function('exports', outputText)(exportsFromModule);
const { affectsQueueDate, queueRealtimeTopic } = exportsFromModule;

test('queue events refresh the selected day and fall back when the date is missing', () => {
  const date = '2026-11-30';
  const other = '2026-11-29';
  assert.equal(affectsQueueDate({ new: { queue_date: date } }, date), true);
  assert.equal(affectsQueueDate({ new: { queue_date: other } }, date), false);
  assert.equal(affectsQueueDate({ old: { queue_date: date }, new: { queue_date: other } }, date), true);
  assert.equal(affectsQueueDate({ old: { id: 'deleted' }, new: {} }, date), true);
  assert.equal(affectsQueueDate({ new: {} }, date), true);
});

test('rapid tab changes create a new topic while the previous channel unsubscribes', () => {
  const first = queueRealtimeTopic('admin', 'q1', '2026-11-30');
  const next = queueRealtimeTopic('admin', 'q1', '2026-11-30');
  assert.notEqual(next, first);
  assert.equal(next.split(':')[1], 'q1');
});
