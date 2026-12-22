import { MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH } from '@/lib/passwordPolicy';
import { supabase } from '../../../lib/supabaseClient';

const STAFF_NAME_STORAGE_KEY = 'dym-admin-staff-name';
const STAFF_NAME_FALLBACK = 'Tài khoản DYM';

let cachedStaffName = '';

export function getInitialStaffName() {
  if (cachedStaffName) return cachedStaffName;
  if (typeof window === 'undefined') return STAFF_NAME_FALLBACK;

  try {
    cachedStaffName =
      window.sessionStorage.getItem(STAFF_NAME_STORAGE_KEY)?.trim() || '';
  } catch {
    cachedStaffName = '';
  }

  return cachedStaffName || STAFF_NAME_FALLBACK;
}

export function rememberStaffName(value: unknown) {
  const nextName = String(value ?? '').trim();
  if (!nextName) return;

  cachedStaffName = nextName;
  try {
    window.sessionStorage.setItem(STAFF_NAME_STORAGE_KEY, nextName);
  } catch {
    // The in-memory cache still prevents a flash during SPA navigation.
  }
}

export function clearRememberedStaffName() {
  cachedStaffName = '';
  try {
    window.sessionStorage.removeItem(STAFF_NAME_STORAGE_KEY);
    window.sessionStorage.removeItem('dym_registration_overrides_v1');
    window.localStorage.removeItem('dym_registration_overrides_v1');
    window.localStorage.removeItem('dym_tt25_customer_extras_v1');
  } catch {
    // Nothing else is required when browser storage is unavailable.
  }
}

// Re-signing in proves the current password and satisfies Supabase's secure_password_change,
// which would otherwise demand an email nonce that internal staff addresses cannot receive.
export async function changeOwnPassword(currentPassword: string, newPassword: string) {
  if (newPassword.length < MIN_PASSWORD_LENGTH || newPassword.length > MAX_PASSWORD_LENGTH) {
    throw new Error(`Mật khẩu mới phải có từ ${MIN_PASSWORD_LENGTH} đến ${MAX_PASSWORD_LENGTH} ký tự.`);
  }
  if (newPassword === currentPassword) {
    throw new Error('Mật khẩu mới phải khác mật khẩu hiện tại.');
  }
  const { data: userData, error: userError } = await supabase.auth.getUser();
  const email = userData.user?.email;
  if (userError || !email) throw new Error('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.');
  const { error: signInError } = await supabase.auth.signInWithPassword({ email, password: currentPassword });
  if (signInError) throw new Error('Mật khẩu hiện tại không đúng.');
  const { error } = await supabase.auth.updateUser({ password: newPassword });
  if (error) throw new Error('Chưa đổi được mật khẩu. Vui lòng thử lại.');
}

export async function signOutAdminSession(scope: 'global' | 'local' = 'global') {
  await supabase.auth.signOut({ scope });
  clearRememberedStaffName();
  window.location.assign('/?page=login');
}
