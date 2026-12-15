const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

function load(relative) {
  const file = path.resolve(__dirname, '../src', relative);
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const exports = {};
  new Function('exports', 'require', code)(exports, () => ({}));
  return exports;
}

test('registration errors follow the customer language instead of the Vietnamese server text', () => {
  const { registrationErrorMessage } = load('features/registration/flow/registrationErrors.ts');
  const server = 'Phiên đăng ký đã hết hạn hoặc không hợp lệ.';
  assert.equal(registrationErrorMessage('vi', 'REGISTRATION_SESSION_EXPIRED', server), server);
  assert.match(registrationErrorMessage('en', 'REGISTRATION_SESSION_EXPIRED', server), /scan the QR code/);
  assert.match(registrationErrorMessage('ja', 'REGISTRATION_SESSION_EXPIRED', server), /QRコード/);
  assert.equal(registrationErrorMessage('en', 'IDENTITY_DOCUMENT_COOLDOWN', 'Try again in 5 min.'), 'Try again in 5 min.');
  // Unknown codes fall back to the caller's localized generic message.
  assert.equal(registrationErrorMessage('en', 'SERVER_ERROR', 'Không thể cấp số thứ tự.'), undefined);
});

test('registration drafts stay per branch, expire with the visit and clear on demand', () => {
  const storage = new Map();
  global.sessionStorage = {
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
    removeItem: (key) => storage.delete(key),
  };
  try {
    const draft = load('features/registration/flow/registrationDraft.ts');
    draft.storeRegistrationDraft('q1', 'flow', { step: 'form' }, 1_000);
    draft.storeRegistrationDraft('q1', 'form', { fullName: 'AN' }, 2_000);
    assert.deepEqual(draft.readRegistrationDraft('q1', 'flow', 3_000), { step: 'form' });
    assert.deepEqual(draft.readRegistrationDraft('q1', 'form', 3_000), { fullName: 'AN' });
    assert.equal(draft.readRegistrationDraft('q7', 'form', 3_000), null);
    assert.equal(draft.readRegistrationDraft('q1', 'form', 2_000 + draft.REGISTRATION_DRAFT_TTL_MS + 1), null);

    // An expired draft does not leak its other part into a fresh save.
    draft.storeRegistrationDraft('q1', 'form', { fullName: 'BINH' }, 2_000 + draft.REGISTRATION_DRAFT_TTL_MS + 1);
    assert.equal(draft.readRegistrationDraft('q1', 'flow', 2_000 + draft.REGISTRATION_DRAFT_TTL_MS + 2), null);

    draft.clearRegistrationDraft();
    assert.equal(draft.readRegistrationDraft('q1', 'form', 3_000), null);
  } finally {
    delete global.sessionStorage;
  }
});
