import { rgb, type PDFFont } from 'pdf-lib';
import { appendTemplate, createPdfPrintSession, getPrintFont, getPrintFontForText, type PdfPrintSession } from './pdfPrintSession';
import { formatDateForPrint, getTodayInVietnam } from '../../../lib/date';
import { drawPdfCheck, drawPdfPageNumbers } from './pdfDrawing';
import { getDefaultTargetPaymentByReason, getTT25PrintCopies, type TT25RegistrationData, type TT25TargetPaymentInfo } from '../tt25Types';
import layouts from './tt25TemplateFields.json';
import { requiresCompanyName } from '../tt25Constants';

export { getTT25PrintCopies } from '../tt25Types';

export function getTT25TemplateInfo(data: TT25RegistrationData): { key: keyof typeof layouts; label: string; pageCount: number } {
  const hanoi = data.branch === 'hn';
  if (/work\s*permit|\bwp\b/i.test(data.checkupReason || '')) {
    const key = hanoi ? 'hn_wp' : 'wp';
    return { key, label: 'Work Permit', pageCount: layouts[key].pageCount };
  }
  if (data.language === 'en' || data.language === 'ja') {
    const key = hanoi ? 'hn_bilingual' : 'bilingual';
    return { key, label: 'Song ngữ Việt - Anh', pageCount: layouts[key].pageCount };
  }
  const key = hanoi ? 'hn_vnm' : 'vnm';
  return { key, label: 'Tiếng Việt', pageCount: layouts[key].pageCount };
}

export function getTT25SignaturePage(key: keyof typeof layouts): number | undefined {
  const signatureName = layouts[key].fields.find((field) => field.field === 'fullName' && field.align === 'center');
  return signatureName ? signatureName.page + 1 : undefined;
}

function formatPaymentSource(payment: TT25TargetPaymentInfo, bilingual: boolean): string {
  if (payment.paymentSource === 'employer') {
    return bilingual ? 'Người sử dụng lao động / Employer' : 'Người sử dụng lao động chi trả';
  }
  if (payment.paymentSource === 'self') {
    return bilingual ? 'Tự chi trả / Self-paid' : 'Người dân tự chi trả';
  }
  return payment.paymentOtherDetails || (bilingual ? 'Khác / Other' : 'Nguồn khác');
}

const assets = new Map<string, Promise<ArrayBuffer>>();
function loadAsset(path: string) {
  let request = assets.get(path);
  if (!request) {
    const version = path.startsWith('/templates/tt25-hcm-') ? '20261119-hcm-v3.3' : '20261113-hanoi-templates';
    request = fetch(`${path}?v=${version}`).then(async (response) => {
      if (!response.ok) throw new Error('Không tải được mẫu TT25 gốc hoặc phông chữ.');
      const bytes = await response.arrayBuffer();
      if (!bytes.byteLength) throw new Error('File mẫu TT25 không có dữ liệu.');
      return bytes;
    }).catch((error) => { assets.delete(path); throw error; });
    assets.set(path, request);
  }
  return request;
}

export async function appendTT25OriginalPdf(data: TT25RegistrationData, session: PdfPrintSession): Promise<void> {
  const info = getTT25TemplateInfo(data);
  const layout = layouts[info.key];
  const fontNames = ['regular', 'bold', 'italic', 'boldItalic'] as const;
  const bytes = await Promise.all([loadAsset(`/templates/${layout.template}`),
    ...['arial.ttf', 'arialbd.ttf', 'ariali.ttf', 'arialbi.ttf'].map((file) => loadAsset(`/fonts/${file}`))]);
  const pages = await appendTemplate(session, layout.template, bytes[0]);
  if (pages.length !== layout.pageCount) throw new Error('Số trang mẫu TT25 không khớp bản gốc.');
  const fonts: Record<string, PDFFont> = {};
  await Promise.all(fontNames.map(async (name, index) => { fonts[name] = await getPrintFont(session, `arial:${name}`, bytes[index + 1]); }));
  const checkupDate = formatDateForPrint(data.checkupDate || getTodayInVietnam());
  const reason = data.checkupReason || '';
  const savedWorkplace = (data.workplace || '').trim();
  const workplace = /khám sức khỏe khác|cá nhân|tự nguyện/i.test(reason)
    && savedWorkplace.toLowerCase() === 'lao động tự do' ? '' : savedWorkplace;
  const targetPayment = data.targetPayment ?? getDefaultTargetPaymentByReason(reason, Boolean(workplace));
  const fullName = (data.fullName || '').trim().toUpperCase();
  const birthDate = formatDateForPrint(data.birthDate);
  const history = data.medicalHistory;
  const values: Record<string, string> = {
    fullName, birthDate,
    footerIdentity: [fullName, birthDate].filter(Boolean).join(' - '),
    documentNumber: `${(data.cccd || '').trim()}/${checkupDate.replaceAll('/', '')}/GKSK-DYM`,
    cccd: data.cccd || '', ethnicity: data.ethnicity || '', bloodGroup: data.bloodGroup || '',
    insuranceNumber: data.insuranceNumber || '', addressDetail: data.addressDetail || '',
    homeWard: [data.ward, data.province].filter(Boolean).join(', '), occupation: data.occupation || '',
    workplace: requiresCompanyName(reason) ? '' : workplace,
    workplaceWard: data.workplaceWard || '',
    phoneNumber: data.phoneNumber || '', email: data.email || '', checkupReason: data.checkupReason || '',
    checkupDate, targetGroup: targetPayment.targetGroup === 'other' ? targetPayment.targetOtherDetails : targetPayment.targetGroup,
    paymentSource: formatPaymentSource(targetPayment, !info.key.endsWith('vnm')),
    familyDetails: history?.familyHistory?.hasDisease ? history.familyHistory.diseaseDetails : '',
    medications: history?.currentTreatment?.isTreating ? history.currentTreatment.medications : '',
    pregnancyDetails: data.gender === 'Nữ' && history?.pregnancyHistory?.hasHistory ? history.pregnancyHistory.details : '',
    personalOtherDetails: history?.personalHistory?.[22] ? history.personalOtherDetails : '',
  };
  for (const field of layout.fields) {
    const text = (values[field.field] || '').replace(/\s+/g, ' ').trim();
    if (!text) continue;
    const font = await getPrintFontForText(session, text, fonts[field.font]);
    const size = Math.min(field.size, field.width / font.widthOfTextAtSize(text, 1));
    const width = font.widthOfTextAtSize(text, size);
    pages[field.page].drawText(text, { x: field.align === 'center' ? field.x - width / 2 : field.x,
      y: field.y, size, font, color: rgb(0, 0, 0) });
  }
  const tick = (point: { page: number; x: number; y: number }) => {
    drawPdfCheck(pages[point.page], point.x, point.y);
  };
  tick(layout.checks.gender[data.gender]);
  if (data.gender === 'Nữ' && data.pregnancyStatus && 'pregnancyStatus' in layout.checks
    && Object.hasOwn(layout.checks.pregnancyStatus, data.pregnancyStatus)) {
    tick(layout.checks.pregnancyStatus[data.pregnancyStatus]);
  }
  // Missing history is left blank, never asserted as a negative answer.
  if (history) {
    if (typeof history.familyHistory?.hasDisease === 'boolean') {
      tick(layout.checks.familyHistory[history.familyHistory.hasDisease ? 'yes' : 'no']);
    }
    for (const [id, points] of Object.entries(layout.checks.personalHistory)) {
      if (typeof history.personalHistory?.[Number(id)] === 'boolean') tick(points[history.personalHistory[Number(id)] ? 'yes' : 'no']);
    }
    if (typeof history.currentTreatment?.isTreating === 'boolean') {
      tick(layout.checks.currentTreatment[history.currentTreatment.isTreating ? 'yes' : 'no']);
    }
    if (data.gender === 'Nữ' && typeof history.pregnancyHistory?.hasHistory === 'boolean') {
      tick(layout.checks.pregnancyHistory[history.pregnancyHistory.hasHistory ? 'yes' : 'no']);
    }
  }
  // Hanoi Work Permit ends with an unprinted reverse side for duplex printing.
  drawPdfPageNumbers(info.key === 'hn_wp' ? pages.slice(0, -1) : pages, fonts.bold, 'number-only');
}

export async function appendTT25PrintPdf(data: TT25RegistrationData, session: PdfPrintSession): Promise<void> {
  for (let copy = 0; copy < getTT25PrintCopies(data); copy++) {
    // Copying from the output PDF flushes subset fonts before later customers add glyphs.
    await appendTT25OriginalPdf(data, session);
  }
}

export async function generateTT25OriginalPdf(data: TT25RegistrationData): Promise<{ blob: Blob; url: string }> {
  const session = await createPdfPrintSession();
  await appendTT25PrintPdf(data, session);
  const output = await session.pdf.save();
  const blob = new Blob([output as BlobPart], { type: 'application/pdf' });
  return { blob, url: URL.createObjectURL(blob) };
}
