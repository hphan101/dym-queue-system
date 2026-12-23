import { supabase } from '../../../lib/supabaseClient';
import { normalizePhoneNumber } from '../../../../../supabase/functions/_shared/phone';
import type { RegistrationDetails, TT25StoredExtras } from './types';
import { getDefaultTargetPaymentByReason, type TT25MedicalHistory } from '../../registration/tt25Types';
import { isWorkPermitCheckup, requiresCompanyName } from '../../registration/tt25Constants';

export interface RegistrationEditableFields {
  full_name: string;
  gender: 'Nam' | 'Nữ';
  birth_date: string;
  phone_number: string;
  identity_document: string;
  company_name: string;
  province: string;
  ward: string;
  address_detail: string;
  tt25_data?: TT25StoredExtras;
}

// Print events and medical history are saved separately, so they are not part of a details edit.
const SEPARATELY_SAVED_EXTRAS = ['printedConsent', 'printedTT25', 'medicalHistory'];

type EditableSnapshotSource = Record<Exclude<keyof RegistrationEditableFields, 'tt25_data'>, unknown> & { tt25_data?: object | null };

// shortcut: compares against the realtime-refreshed row, not inside the save RPC; move the check into
// update_registration_details if two desks still overwrite each other within the realtime delay.
export function registrationEditSnapshot(row: EditableSnapshotSource): string {
  const extras = Object.fromEntries(Object.entries(row.tt25_data ?? {})
    .filter(([key]) => !SEPARATELY_SAVED_EXTRAS.includes(key)));
  // jsonb and the optimistic local row order keys differently, so sort them at every level.
  const sortKeys = (_key: string, value: unknown) => value && typeof value === 'object' && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value).sort(([x], [y]) => x.localeCompare(y))) : value;
  return JSON.stringify([
    row.full_name, row.gender, row.birth_date, row.phone_number, row.identity_document,
    row.company_name, row.province, row.ward, row.address_detail, extras,
  ], sortKeys);
}

export async function saveRegistrationEdit(
  id: string,
  fields: RegistrationEditableFields,
): Promise<void> {
  if (!id) throw new Error('Không tìm thấy hồ sơ cần cập nhật.');
  const extras = fields.tt25_data ? { ...fields.tt25_data } : null;
  // Editing a profile must not overwrite print events from another workstation.
  if (extras) for (const key of SEPARATELY_SAVED_EXTRAS) delete extras[key as keyof TT25StoredExtras];
  const { error } = await supabase.rpc('update_registration_details', {
    p_registration_id: id,
    p_full_name: fields.full_name.trim(),
    p_birth_date: fields.birth_date.trim(),
    p_gender: fields.gender,
    p_phone_number: normalizePhoneNumber(fields.phone_number),
    p_identity_document: fields.identity_document.trim().toUpperCase(),
    p_company_name: fields.company_name.trim(),
    p_province: fields.province.trim(),
    p_ward: fields.ward.trim(),
    p_address_detail: fields.address_detail.trim(),
    p_tt25_data: extras,
  });
  if (error) {
    if (error.code === 'PREVIEW_DATA_REQUIRED')
      throw new Error('Bản thử dùng họ tên và địa chỉ có chữ “thử”, hộ chiếu bắt đầu bằng DEMO- hoặc CCCD bắt đầu bằng 000, và số điện thoại dạng 00000000xx.');
    throw new Error('Không thể lưu hồ sơ. Vui lòng kiểm tra thông tin và thử lại.');
  }
}

/** What a customer still lacks before their exam form can become `reason`; same rules as the registration form. */
export function getCheckupReasonError(reason: string, company: string, phone: string): string | null {
  if (requiresCompanyName(reason) && !company.trim()) return 'Khám theo công ty cần có tên công ty.';
  if (!isWorkPermitCheckup(reason) && !/^0[35789]\d{8}$/.test(normalizePhoneNumber(phone)))
    return 'Hình thức khám này cần số điện thoại di động Việt Nam gồm 10 số.';
  return null;
}

/** Changes the exam form only, and returns the customer as saved. */
export async function saveCheckupReason(
  row: RegistrationDetails, reason: string, company: string, phone: string,
): Promise<RegistrationDetails> {
  // A company typed before switching to another reason is not part of the change.
  const companyName = requiresCompanyName(reason) ? company.trim() : row.company_name ?? '';
  const invalid = getCheckupReasonError(reason, companyName, phone);
  if (invalid) throw new Error(invalid);
  // Who is examined and who pays are printed on page 2 and follow the reason.
  const extras = { checkupReason: reason, targetPayment: getDefaultTargetPaymentByReason(reason) };
  const phoneNumber = isWorkPermitCheckup(reason) ? row.phone_number ?? '' : normalizePhoneNumber(phone);
  await saveRegistrationEdit(row.id, {
    full_name: row.full_name,
    gender: row.gender === 'Nữ' ? 'Nữ' : 'Nam',
    birth_date: row.birth_date,
    phone_number: phoneNumber,
    identity_document: row.identity_document,
    company_name: companyName,
    province: row.province,
    ward: row.ward,
    address_detail: row.address_detail,
    tt25_data: extras,
  });
  return { ...row, phone_number: phoneNumber, company_name: companyName, tt25_data: { ...row.tt25_data, ...extras } };
}

export type MedicalHistoryEdit = Omit<TT25MedicalHistory, 'commitmentAgreed'>;

export async function saveRegistrationMedicalHistory(
  id: string, history: MedicalHistoryEdit, expected: TT25MedicalHistory | null,
): Promise<TT25MedicalHistory> {
  const { data, error } = await supabase.rpc('update_registration_medical_history', {
    p_registration_id: id, p_history: history, p_expected_history: expected,
  });
  if (error?.message.includes('MEDICAL_HISTORY_CHANGED')) {
    throw new Error('Tiền sử đã được sửa ở máy khác. Hãy sao chép nội dung đang nhập và tải lại hồ sơ.');
  }
  if (error?.code === 'PREVIEW_DATA_REQUIRED') throw new Error('Nội dung ghi chú trên bản thử cần có chữ “thử” hoặc “test”.');
  if (error || !data) throw new Error('Chưa lưu được tiền sử. Vui lòng kiểm tra quyền chỉnh sửa và thử lại.');
  return data as TT25MedicalHistory;
}
