const { test } = require('node:test');
const assert = require('node:assert/strict');

test('registration time can omit the date while other date-time displays retain it', () => {
  const { formatRegistrationTime } = load('features/admin/shared/adminFormatters.ts', {});
  assert.equal(formatRegistrationTime('2026-11-09T03:38:00Z', false), '10:38');
  assert.match(formatRegistrationTime('2026-11-09T03:38:00Z'), /09\/11\/2026/);
});
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

function storage() {
  const values = new Map();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key),
  };
}

function load(file, mocks = {}, globals = {}) {
  const source = fs.readFileSync(path.join(__dirname, '../src', file), 'utf8');
  const code = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const exports = {};
  const generic = new Proxy({}, { get: (_, name) => String(name) });
  vm.runInNewContext(code, {
    exports, console, Date, ...globals,
    require: (name) => {
      if (name in mocks) return mocks[name];
      if (name.endsWith('/_shared/phone')) return load('../../supabase/functions/_shared/phone.ts');
      if (name === '@/features/admin/shared/useStaffPermissions') return { useStaffPermissions: () => ({ can: () => true }) };
      if (name === './pdfBrowser' || name === './usePrintModalDismiss') {
        return load(path.join(path.dirname(file), `${name}.ts`), mocks, globals);
      }
      return generic;
    },
  });
  return exports;
}

function reactHarness(initialStates = []) {
  const states = [...initialStates];
  let index = 0;
  const react = {
    useState(initial) {
      const slot = index++;
      if (!(slot in states)) states[slot] = typeof initial === 'function' ? initial() : initial;
      return [states[slot], (value) => { states[slot] = typeof value === 'function' ? value(states[slot]) : value; }];
    },
    useEffect() {}, useRef: (value) => ({ current: value }),
    useCallback: (fn) => fn, useMemo: (fn) => fn(), useId: () => 'test',
    lazy: () => 'LazyComponent',
  };
  return {
    states,
    mocks: {
      react: { __esModule: true, default: react, ...react },
      'react/jsx-runtime': { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }) },
    },
  };
}

function elements(node) {
  if (!node || typeof node !== 'object') return [];
  if (Array.isArray(node)) return node.flatMap(elements);
  return [node, ...elements(node.props?.children)];
}

const fields = {
  full_name: ' Nguyễn Văn A ', gender: 'Nam', birth_date: '2000-01-01',
  phone_number: '090 123 4567', identity_document: ' b1234567 ',
  company_name: '', province: 'Hà Nội', ward: 'Cầu Giấy', address_detail: '123 đường A',
};

test('failed saves reject, never write a local success, and can be retried', async () => {
  let error = { message: 'INVALID_DATA' };
  let args;
  const localStorage = storage();
  const sessionStorage = storage();
  const { saveRegistrationEdit } = load('features/admin/registrations/registrationEdits.ts', {
    '../../../lib/supabaseClient': { supabase: { rpc: async (_, input) => { args = input; return { error }; } } },
  }, { window: { localStorage, sessionStorage } });
  await assert.rejects(saveRegistrationEdit('patient', fields), /Không thể lưu/);
  assert.equal(sessionStorage.getItem('dym_registration_overrides_v1'), null);
  error = null;
  await saveRegistrationEdit('patient', fields);
  assert.equal(args.p_full_name, 'Nguyễn Văn A');
  assert.equal(args.p_phone_number, '0901234567');
  assert.equal(args.p_identity_document, 'B1234567');
  // Staff may switch the customer's language, which picks the TT25 print template.
  await saveRegistrationEdit('patient', { ...fields, tt25_data: { language: 'en', printedTT25: true } });
  assert.equal(args.p_tt25_data.language, 'en');
  assert.equal('printedTT25' in args.p_tt25_data, false);
});

test('staff can correct the exam form without touching the rest of the profile', async () => {
  let args;
  const { saveCheckupReason } = load('features/admin/registrations/registrationEdits.ts', {
    '../../../lib/supabaseClient': { supabase: { rpc: async (_, input) => { args = input; return { error: null }; } } },
    '../../registration/tt25Types': load('features/registration/tt25Types.ts'),
    '../../registration/tt25Constants': load('features/registration/tt25Constants.ts'),
  });
  const { CHECKUP_REASONS: [company, workPermit, other] } = load('features/registration/tt25Constants.ts');
  const medicalHistory = { commitmentAgreed: true };
  const row = { ...fields, id: 'patient', tt25_data: { checkupReason: workPermit, language: 'ja', medicalHistory } };

  await assert.rejects(saveCheckupReason(row, company, '  ', row.phone_number), /tên công ty/);
  assert.equal(args, undefined);
  const saved = await saveCheckupReason(row, company, ' Công ty ABC ', row.phone_number);
  assert.equal(args.p_company_name, 'Công ty ABC');
  // Only the changed keys are sent; the database merges them into the stored data.
  assert.deepEqual(Object.keys(args.p_tt25_data).sort(), ['checkupReason', 'targetPayment']);
  assert.equal(args.p_tt25_data.targetPayment.paymentSource, 'employer');
  assert.equal(saved.tt25_data.language, 'ja');
  assert.equal(saved.tt25_data.medicalHistory, medicalHistory);

  // Only a Work Permit customer may have no phone number.
  const noPhone = { ...row, phone_number: '' };
  await assert.rejects(saveCheckupReason(noPhone, other, '', ''), /số điện thoại/);
  await saveCheckupReason(noPhone, other, '', '0912 345 678');
  assert.equal(args.p_phone_number, '0912345678');
  await saveCheckupReason({ ...noPhone, tt25_data: { checkupReason: company } }, workPermit, 'typed then abandoned', '');
  assert.equal(args.p_phone_number, '');
  assert.equal(args.p_company_name, '');
});

test('edit conflicts ignore key order and print events but catch another desk\'s change', () => {
  const { registrationEditSnapshot } = load('features/admin/registrations/registrationEdits.ts', {
    '../../../lib/supabaseClient': { supabase: {} },
  });
  const base = registrationEditSnapshot({ ...fields, tt25_data: { language: 'en', job: { a: 1, b: 2 } } });
  assert.equal(registrationEditSnapshot({ ...fields, tt25_data: { job: { b: 2, a: 1 }, language: 'en', printedTT25: true } }), base);
  assert.notEqual(registrationEditSnapshot({ ...fields, tt25_data: { language: 'ja', job: { a: 1, b: 2 } } }), base);
  assert.notEqual(registrationEditSnapshot({ ...fields, ward: 'Ba Đình', tt25_data: { language: 'en', job: { a: 1, b: 2 } } }), base);
});

test('network failures propagate to the edit form', async () => {
  const { saveRegistrationEdit } = load('features/admin/registrations/registrationEdits.ts', {
    '../../../lib/supabaseClient': { supabase: { rpc: async () => { throw new Error('offline'); } } },
  });
  await assert.rejects(saveRegistrationEdit('patient', fields), /offline/);
});

test('queue receipts restore only for the same branch and Vietnam date', () => {
  const localStorage = storage();
  const receipt = load('features/registration/flow/registrationReceipt.ts', {
    '../../../lib/date': { getTodayInVietnam: () => '2026-11-01' },
  }, { localStorage });
  localStorage.setItem('dym_registration_step', 'success');
  localStorage.setItem('dym_registration_queue', '0001');
  assert.equal(receipt.readRegistrationReceipt('q1'), null);
  receipt.storeRegistrationReceipt({ branch: 'q1', queueDate: '2026-11-01', queueNumber: '0042' });
  assert.equal(receipt.readRegistrationReceipt('q1').queueNumber, '0042');
  assert.equal(receipt.readRegistrationReceipt('q7'), null);
  assert.equal(receipt.readRegistrationReceipt(null), null);
  assert.equal(receipt.readRegistrationReceipt('q1', '2026-11-02'), null);
  receipt.storeRegistrationReceipt({ branch: 'q1', queueDate: '2026-11-01', queueNumber: '042' });
  assert.equal(receipt.readRegistrationReceipt('q1').queueNumber, '042');
  receipt.clearRegistrationReceipt();
  assert.equal(receipt.readRegistrationReceipt('q1'), null);
  localStorage.setItem('dym_registration_receipt_v2', '{broken');
  assert.equal(receipt.readRegistrationReceipt('q1'), null);
});

test('receipt storage errors do not turn a successful registration into a failure', () => {
  const receipt = load('features/registration/flow/registrationReceipt.ts', {}, {
    localStorage: new Proxy({}, { get: () => () => { throw new Error('storage blocked'); } }),
  });
  assert.doesNotThrow(() => receipt.storeRegistrationReceipt({ branch: 'q1', queueDate: '2026-11-01', queueNumber: '0001' }));
  assert.equal(receipt.readRegistrationReceipt('q1', '2026-11-01'), null);
});

test('print status remains unchanged until the server confirms, including on failure', async () => {
  const localStorage = storage();
  let finish;
  const status = load('features/admin/registrations/usePrintStatus.ts', {
    react: {},
    '../../../lib/supabaseClient': { supabase: { rpc: () => new Promise((resolve) => { finish = resolve; }) } },
  }, { window: { localStorage, dispatchEvent() {} }, CustomEvent: class {} });
  const failed = status.markRegistrationPrinted('patient', 'tt25');
  assert.equal(localStorage.getItem('dym_registration_print_status_v1'), null);
  finish({ error: { message: 'offline' } });
  await assert.rejects(failed);
  assert.equal(localStorage.getItem('dym_registration_print_status_v1'), null);
  const success = status.markRegistrationPrinted('patient', 'tt25');
  finish({ error: null });
  await success;
  assert.equal(JSON.parse(localStorage.getItem('dym_registration_print_status_v1')).patient.tt25, true);
});

for (const name of ['TT25PrintModal', 'ConsentPrintModal']) {
  test(`${name}: only the Print action marks printed; preview and download do not`, async () => {
    const harness = reactHarness(name === 'ConsentPrintModal'
      ? ['blob:pdf', false, null, 'all', null, true] : ['blob:pdf', false, null, null, true]);
    let confirmations = 0;
    const component = load(`features/registration/printing/${name}.tsx`, {
      ...harness.mocks, 'react-dom': { createPortal: (tree) => tree },
      './consentPdfService': {
        getConsentFormLanguage: () => 'vi', getConsentPageIndices: () => [0, 1],
      },
      './tt25HcmPdfService': {
        getTT25TemplateInfo: () => ({ key: 'vnm', label: 'Tiếng Việt', pageCount: 9 }),
        getTT25PrintCopies: () => 1,
        getTT25SignaturePage: () => 2,
      },
    }, {
      window: { print() {}, open: () => ({}), innerWidth: 1280 }, navigator: { userAgent: 'Desktop', maxTouchPoints: 0 },
      document: { body: { appendChild() {}, removeChild() {} }, createElement: () => ({ click() {} }) },
    });
    const tree = component[name]({ isOpen: true, data: { fullName: 'Test', queueNumber: '0001' }, onClose() {}, onPrinted: async () => { confirmations++; } });
    assert.equal(confirmations, 0);
    const nodes = elements(tree);
    nodes.find((n) => n.props?.onClick?.name === 'handleDownload').props.onClick();
    assert.equal(confirmations, 0);
    nodes.find((n) => n.props?.onClick?.name === 'handlePrint').props.onClick();
    assert.equal(confirmations, 1);
    assert.equal(nodes.some((n) => n.type === 'PrintConfirmationButton'), false);
  });
}

test('printing both documents uses one request and reprinting never resets a status', async () => {
  const localStorage = storage();
  const requests = [];
  const status = load('features/admin/registrations/usePrintStatus.ts', {
    react: {},
    '../../../lib/supabaseClient': { supabase: { rpc: async (_, args) => { requests.push(args); return { error: null }; } } },
  }, { window: { localStorage, dispatchEvent() {} }, CustomEvent: class {} });
  await status.markRegistrationPrinted('patient', 'both');
  assert.equal(requests.length, 1);
  assert.equal(requests[0].p_printed_consent, true);
  assert.equal(requests[0].p_printed_tt25, true);
  await status.markRegistrationPrinted('patient', 'consent');
  assert.equal(requests[1].p_printed_consent, true);
  assert.equal(requests[1].p_printed_tt25, null);
  const item = JSON.parse(localStorage.getItem('dym_registration_print_status_v1')).patient;
  assert.equal(item.consent, true);
  assert.equal(item.tt25, true);
});

test('bulk print marks every selected customer in one request', async () => {
  const localStorage = storage();
  const requests = [];
  const status = load('features/admin/registrations/usePrintStatus.ts', {
    react: {},
    '../../../lib/supabaseClient': { supabase: { rpc: async (name, args) => { requests.push({ name, args }); return { error: null }; } } },
  }, { window: { localStorage, dispatchEvent() {} }, CustomEvent: class {} });
  await status.markRegistrationsPrinted(['a', 'b', 'c'], 'tt25');
  assert.equal(requests.length, 1);
  assert.equal(requests[0].name, 'update_registrations_print_status');
  assert.equal(requests[0].args.p_registration_ids.join(), 'a,b,c');
  assert.equal(requests[0].args.p_printed_consent, null);
  const saved = JSON.parse(localStorage.getItem('dym_registration_print_status_v1'));
  assert.equal(saved.c.tt25, true);
  assert.equal(saved.c.consent, false);
});

test('editing a profile cannot overwrite print status from another workstation', async () => {
  let request;
  const { saveRegistrationEdit } = load('features/admin/registrations/registrationEdits.ts', {
    '../../../lib/supabaseClient': { supabase: { rpc: async (_, args) => { request = args; return { error: null }; } } },
  });
  const extras = { occupation: 'Kế toán', pregnancyStatus: 'suspected', printedConsent: false, printedTT25: false };
  await saveRegistrationEdit('patient', { ...fields, gender: 'Nữ', tt25_data: extras });
  assert.equal(request.p_tt25_data.occupation, 'Kế toán');
  assert.equal(request.p_tt25_data.pregnancyStatus, 'suspected');
  assert.equal('printedConsent' in request.p_tt25_data, false);
  assert.equal('printedTT25' in request.p_tt25_data, false);
  assert.equal(extras.printedTT25, false);
});

test('reception fetches rows beyond the API response limit', async () => {
  const rows = Array.from({ length: 1001 }, (_, index) => ({ queue_number: index + 1 }));
  const ranges = [];
  const { fetchRegistrationPages } = load('features/admin/shared/fetchRegistrationPages.ts', {
    '../../../lib/supabaseClient': { supabase: {
      rpc: (name) => {
        assert.equal(name, 'get_dashboard_registrations');
        return { order: (column) => {
          assert.equal(column, 'queue_number');
          return { range: async (first, last) => {
            ranges.push([first, last]);
            return { data: rows.slice(first, last + 1), error: null };
          } };
        } };
      },
    } },
  });

  const result = await fetchRegistrationPages('get_dashboard_registrations', 'q1', '2026-11-21');
  assert.deepEqual(Array.from(result), rows);
  assert.deepEqual(ranges, [[0, 999], [1000, 1999]]);
});

test('reception prints the latest server record and ignores obsolete browser overrides', async () => {
  const harness = reactHarness();
  const oldStorage = storage();
  oldStorage.setItem('dym_registration_overrides_v1', JSON.stringify({ patient: { full_name: 'Stale local name' } }));
  const row = {
    id: 'patient', branch: 'q1', date: '2026-11-01', queueNumber: '0001',
    fullName: 'Name before refresh', birthDate: '01/01/2000', gender: 'Nam',
    phone: '0901234567', companyName: '', status: 'waiting',
  };
  let marked = false;
  const { buildPrintData } = load('features/admin/registrations/buildPrintData.ts', {
    '../../registration/tt25Types': {
      createDefaultTT25Data: (data) => data,
      getDefaultTargetPaymentByReason: () => ({}),
    },
    '../../../lib/queueNumber': { formatQueueNumber: (n) => String(n) },
  });
  const { QueueTable } = load('features/admin/reception/QueueTable.tsx', {
    ...harness.mocks,
    '../registrations/usePrintStatus': { usePrintStatus: () => ({ getStatus: () => ({}), markPrinted: () => { marked = true; } }) },
    './queueConstants': { STATUS_META: { waiting: { label: 'Chờ gọi' } } },
    '../shared/adminFormatters': { calculateAge: () => 26, formatPhone: (s) => s },
    '../registrations/buildPrintData': { buildPrintData },
    '../../registration/tt25Types': {
      createDefaultTT25Data: (data) => data,
      getDefaultTargetPaymentByReason: () => ({}),
    },
    '../../../lib/supabaseClient': { supabase: { rpc: () => ({
      eq: (column, value) => {
        assert.equal(column, 'id');
        assert.equal(value, row.id);
        return { maybeSingle: async () => ({
          data: { id: row.id, full_name: 'Latest server name', birth_date: '2000-01-01',
            gender: 'Nữ', phone_number: row.phone, company_name: '', queue_date: row.date,
            tt25_data: { pregnancyStatus: 'suspected' },
            identity_document: 'B1234567', province: 'Hà Nội', ward: 'Cầu Giấy', address_detail: '123 đường A' },
          error: null,
        }) };
      },
    }) } },
  }, { window: { sessionStorage: oldStorage, localStorage: oldStorage } });
  const tree = QueueTable({
    statusFilter: 'all',
    filteredRows: [row], query: '', resultQuery: '', branchName: 'Q1',
    date: row.date, today: row.date,
  });
  elements(tree).find((n) => n.props?.title === 'In phiếu khám sức khỏe TT25').props.onClick();
  await new Promise(setImmediate);
  assert.equal(harness.states[0].fullName, 'Latest server name');
  assert.equal(harness.states[0].cccd, 'B1234567');
  assert.equal(harness.states[0].pregnancyStatus, 'suspected');
  assert.equal(marked, false);
});
