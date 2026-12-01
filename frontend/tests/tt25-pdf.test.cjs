const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const { PDFDocument, PDFPage } = require('pdf-lib');
const fontkit = require('@pdf-lib/fontkit');
const frontend = path.resolve(__dirname, '..');
const layout = require('../src/features/registration/printing/tt25TemplateFields.json');
function execute(file, dependencies, fetchAsset) {
  const code = ts.transpileModule(fs.readFileSync(path.join(frontend, file), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText;
  const exports = {};
  new Function('exports', 'require', 'fetch', 'Blob', 'URL', code)(exports, (name) => {
    if (!(name in dependencies)) throw new Error(`Missing dependency: ${name}`);
    return dependencies[name];
  }, fetchAsset, Blob, URL);
  return exports;
}
function loadService() {
  const date = { ...execute('src/lib/date.ts', {}), getTodayInVietnam: () => '2026-11-02' };
  const drawing = execute('src/features/registration/printing/pdfDrawing.ts', { 'pdf-lib': require('pdf-lib') });
  const types = execute('src/features/registration/tt25Types.ts', {});
  return execute('src/features/registration/printing/tt25HcmPdfService.ts', {
    'pdf-lib': require('pdf-lib'), '@pdf-lib/fontkit': fontkit, '../../../lib/date': date,
    './pdfDrawing': drawing, '../tt25Types': types, './tt25TemplateFields.json': layout,
    '../tt25Constants': execute('src/features/registration/tt25Constants.ts', {}),
    './pdfPrintSession': require('./helpers/pdf-print-session.cjs'),
  }, async (url) => {
    const bytes = fs.readFileSync(path.join(frontend, 'public', url.split('?')[0]));
    return { ok: true, arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) };
  });
}
const customer = {
  branch: 'q1', language: 'vi', fullName: 'Nguyễn Thị Minh Anh', gender: 'Nữ',
  birthDate: '1995-03-21', cccd: '001195012345', ethnicity: 'Kinh', bloodGroup: 'O (Rh+)',
  insuranceNumber: 'DN1234567890123', addressDetail: '39 Lê Duẩn', ward: 'Bến Nghé', province: 'Hồ Chí Minh',
  occupation: 'Nhân viên văn phòng', workplace: 'Công ty TNHH Kiểm Tra Biểu Mẫu', workplaceWard: 'Quận 1, Hồ Chí Minh',
  phoneNumber: '0901234567', email: 'khach@example.test', checkupReason: 'Khám sức khỏe định kì doanh nghiệp',
  checkupDate: '2026-11-02', targetPayment: { targetGroup: '15', paymentSource: 'employer' },
  medicalHistory: {
    familyHistory: { hasDisease: true, diseaseDetails: 'Đái tháo đường' },
    personalHistory: Object.fromEntries(Array.from({ length: 22 }, (_, i) => [i + 1, i % 2 === 1])),
    personalOtherDetails: 'Dị ứng thời tiết',
    currentTreatment: { isTreating: true, medications: 'Vitamin D, mỗi ngày một viên' },
    pregnancyHistory: { hasHistory: true, details: 'Sinh thường năm 2020' }, commitmentAgreed: true,
  },
};
if (require.main === module) {
test('TT25 selects each branch template by language and Work Permit', () => {
  const service = loadService();
  assert.equal(service.getTT25TemplateInfo(customer).key, 'vnm');
  assert.equal(service.getTT25TemplateInfo({ ...customer, language: 'en' }).key, 'bilingual');
  assert.equal(service.getTT25TemplateInfo({ ...customer, language: 'ja' }).key, 'bilingual');
  for (const language of ['vi', 'en']) assert.equal(service.getTT25TemplateInfo({ ...customer, language, checkupReason: 'Khám sức khỏe bổ sung hồ sơ xin Work Permit' }).key, 'wp');
  assert.equal(service.getTT25TemplateInfo({ ...customer, checkupReason: 'Khám sức khỏe khác' }).key, 'vnm');
  assert.equal(service.getTT25TemplateInfo({ ...customer, branch: 'hn' }).key, 'hn_vnm');
  assert.equal(service.getTT25TemplateInfo({ ...customer, branch: 'hn', language: 'en' }).key, 'hn_bilingual');
  for (const language of ['vi', 'en']) assert.equal(service.getTT25TemplateInfo({ ...customer, branch: 'hn', language, checkupReason: 'Work Permit' }).key, 'hn_wp');
  for (const [key, page] of Object.entries({ vnm: 2, bilingual: 3, wp: 4, hn_vnm: 2, hn_bilingual: 4, hn_wp: 4 })) {
    assert.equal(service.getTT25SignaturePage(key), page, key);
  }
  for (const checkupReason of ['Khám sức khỏe định kì doanh nghiệp', 'Khám sức khỏe định kỳ theo công ty', '']) {
    assert.equal(service.getTT25PrintCopies({ checkupReason }), 1);
  }
  for (const checkupReason of ['Work Permit', 'Khám sức khỏe khác', 'Khám sức khỏe cá nhân tự nguyện', 'Khám sức khỏe đi học/đi làm']) {
    assert.equal(service.getTT25PrintCopies({ checkupReason }), 2);
  }
});
test('TT25 fills 8/12/12-page PDFs and all 22 history answers', async () => {
  const service = loadService();
  const drawn = [];
  const segments = [];
  const drawText = PDFPage.prototype.drawText;
  const drawLine = PDFPage.prototype.drawLine;
  let lines = 0;
  PDFPage.prototype.drawText = function (text, options) { drawn.push({ text, options }); return drawText.call(this, text, options); };
  PDFPage.prototype.drawLine = function (options) { lines++; segments.push(options); return drawLine.call(this, options); };
  try {
    for (const [language, reason, pages] of [['vi', customer.checkupReason, 8], ['en', customer.checkupReason, 12], ['vi', 'Work Permit', 24]]) {
      drawn.length = 0; segments.length = 0; lines = 0;
      const data = { ...customer, language, checkupReason: reason, pregnancyStatus: 'suspected' };
      const result = await service.generateTT25OriginalPdf(data);
      try {
        assert.equal((await PDFDocument.load(await result.blob.arrayBuffer())).getPageCount(), pages);
        const copies = service.getTT25PrintCopies(data);
        const numbers = Array.from({ length: pages / copies }, (_, index) => String(index + 1));
        assert.deepEqual(drawn.filter(({ options }) => options.y === 26 && options.size === 10).map(({ text }) => text),
          Array.from({ length: copies }, () => numbers).flat());
        assert.equal(lines, reason === 'Work Permit' ? 104 : 54);
        if (reason !== 'Work Permit') {
          const point = layout[service.getTT25TemplateInfo(data).key].checks.pregnancyStatus.suspected;
          assert.ok(segments.some(({ start }) => Math.abs(start.x - point.x + 2.5) < .01 && Math.abs(start.y - point.y - .1) < .01));
        }
        assert.deepEqual(segments[0].end, segments[1].start, 'tick strokes must join instead of crossing');
        assert.ok(segments[0].start.y > segments[0].end.y && segments[1].end.y > segments[1].start.y);
        for (const text of ['NGUYỄN THỊ MINH ANH', '0901234567', 'khach@example.test', 'Dị ứng thời tiết', 'Sinh thường năm 2020']) assert.ok(drawn.some((item) => item.text === text), text);
        assert.ok(drawn.some((item) => item.text === '001195012345/02112026/GKSK-DYM'));
        assert.equal(drawn.some((item) => item.text === customer.workplace), reason === 'Work Permit', 'company names are omitted only for corporate TT25');
        assert.equal(customer.workplace, 'Công ty TNHH Kiểm Tra Biểu Mẫu', 'source data must remain available to consent/refusal printing');
      } finally { URL.revokeObjectURL(result.url); }
    }
    for (const workplace of ['Lao động tự do', 'Công ty ABC']) {
      drawn.length = 0;
      const result = await service.generateTT25OriginalPdf({ ...customer, checkupReason: 'Khám sức khỏe khác', workplace });
      URL.revokeObjectURL(result.url);
      assert.equal(drawn.some((item) => item.text === workplace), workplace === 'Công ty ABC');
    }
    lines = 0;
    drawn.length = 0;
    const blank = await service.generateTT25OriginalPdf({ ...customer, email: undefined, medicalHistory: undefined });
    URL.revokeObjectURL(blank.url);
    assert.equal(lines, 2, 'missing medical history must not be marked No');
    const emailField = layout.vnm.fields.find((field) => field.field === 'email');
    assert.equal(drawn.some(({ options }) => options.x === emailField.x && options.y === emailField.y), false);
    lines = 0;
    drawn.length = 0;
    const partial = await service.generateTT25OriginalPdf({ ...customer, medicalHistory: {
      familyHistory: { hasDisease: true, diseaseDetails: 'Tiền sử gia đình đã sửa' },
      personalHistory: { 7: true }, personalOtherDetails: '', currentTreatment: { isTreating: null, medications: '' },
      pregnancyHistory: { hasHistory: null, details: '' }, commitmentAgreed: false,
    } });
    URL.revokeObjectURL(partial.url);
    assert.equal(lines, 6, 'only gender and the two recorded answers should be ticked');
    assert.ok(drawn.some(({ text }) => text === 'Tiền sử gia đình đã sửa'));
    const hanoi = await service.generateTT25OriginalPdf({ ...customer, branch: 'hn' });
    try { assert.equal((await PDFDocument.load(await hanoi.blob.arrayBuffer())).getPageCount(), 8); }
    finally { URL.revokeObjectURL(hanoi.url); }
  } finally { PDFPage.prototype.drawText = drawText; PDFPage.prototype.drawLine = drawLine; }
});

test('Hanoi templates fill all history answers and keep only WP duplex padding', async () => {
  const service = loadService();
  const original = PDFPage.prototype.drawText;
  const originalLine = PDFPage.prototype.drawLine;
  let texts = [], pageNumbers = [], lines = 0;
  PDFPage.prototype.drawText = function (text, options) {
    texts.push(text);
    if (options.y === 26 && options.size === 10) pageNumbers.push(text);
    return original.call(this, text, options);
  };
  PDFPage.prototype.drawLine = function (...args) { lines++; return originalLine.apply(this, args); };
  try {
    for (const [language, reason, expected, copies, blank] of [
      ['vi', customer.checkupReason, 8, 1, false], ['en', customer.checkupReason, 12, 1, false],
      ['vi', 'Work Permit', 12, 2, true], ['en', 'Work Permit', 12, 2, true],
    ]) {
      texts = []; pageNumbers = []; lines = 0;
      const data = { ...customer, branch: 'hn', language, checkupReason: reason };
      const info = service.getTT25TemplateInfo(data);
      const template = layout[info.key];
      assert.equal(info.pageCount, expected);
      for (const field of template.fields) assert.ok(field.page < expected, field.field);
      const result = await service.generateTT25OriginalPdf(data);
      try {
        const pdf = await PDFDocument.load(await result.blob.arrayBuffer());
        assert.equal(pdf.getPageCount(), expected * copies);
        assert.equal(lines, 52 * copies);
        assert.equal(texts.includes(customer.workplace), reason === 'Work Permit', 'Hanoi corporate TT25 omits company names in both languages');
        for (const text of ['NGUYỄN THỊ MINH ANH', '001195012345', 'Đái tháo đường', 'Dị ứng thời tiết', 'Vitamin D, mỗi ngày một viên', 'Sinh thường năm 2020']) assert.ok(texts.includes(text), `${info.key}: ${text}`);
        assert.equal(texts.includes(customer.email), reason !== 'Work Permit', 'print email when the existing template has a field');
        const numberedPages = blank ? expected - 1 : expected;
        const numbers = Array.from({ length: numberedPages }, (_, index) => String(index + 1));
        assert.deepEqual(pageNumbers, Array.from({ length: copies }, () => numbers).flat());
        for (let page = 0; page < pdf.getPageCount(); page++) {
          const empty = (pdf.getPage(page).node.Contents()?.asArray().length ?? 0) === 0;
          assert.equal(empty, blank && page % expected === expected - 1, `unexpected blank at ${info.key} page ${page}`);
        }
      } finally { URL.revokeObjectURL(result.url); }
    }
  } finally { PDFPage.prototype.drawText = original; PDFPage.prototype.drawLine = originalLine; }
});
test('mixed TT25 bulk printing preserves the configured template lengths', async () => {
  const service = loadService();
  const bulk = execute('src/features/registration/printing/bulkPrintPdfDocument.ts', {
    'pdf-lib': require('pdf-lib'), './tt25HcmPdfService': service,
    './pdfPrintSession': require('./helpers/pdf-print-session.cjs'),
    './consentPdfService': { generateConsentPdf: () => { throw new Error('Consent is not selected'); } },
  });
  const result = await bulk.generateBulkPrintPdfBytes([
    customer, { ...customer, language: 'en' }, { ...customer, checkupReason: 'Work Permit' },
  ], 'tt25');
  const pdf = await PDFDocument.load(result);
  assert.equal(pdf.getPageCount(), 44, '8, 12, two WP copies of 12 pages');
});
}
module.exports = { loadService, customer };
