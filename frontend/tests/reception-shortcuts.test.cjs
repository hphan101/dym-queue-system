const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const file = path.resolve(__dirname, '../src/features/admin/reception/queueShortcuts.ts');
const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
const moduleExports = {};
new Function("exports", code)(moduleExports);
const { ignoresCallNextShortcut } = moduleExports;

const element = (inside) => ({ closest: (selector) => (inside && selector.includes(inside) ? {} : null) });

test('Space calls the next number once, never while held or inside buttons and dialogs', () => {
  assert.equal(ignoresCallNextShortcut({ repeat: false, target: element(null) }), false);
  assert.equal(ignoresCallNextShortcut({ repeat: false, target: null }), false);
  assert.equal(ignoresCallNextShortcut({ repeat: true, target: element(null) }), true);
  assert.equal(ignoresCallNextShortcut({ repeat: false, target: element('button') }), true);
  assert.equal(ignoresCallNextShortcut({ repeat: false, target: element('[role="dialog"]') }), true);
});
