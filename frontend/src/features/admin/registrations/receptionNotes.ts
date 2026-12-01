import { supabase } from '../../../lib/supabaseClient';

export class ReceptionNoteConflictError extends Error {}
export class ReceptionNoteLockError extends Error {}

export const receptionNoteLocksEnabled = typeof __DYM_CLOUDFLARE__ === 'undefined' || !__DYM_CLOUDFLARE__;

export function createReceptionNoteLockToken() {
  // getRandomValues also works when testing over HTTP on the local network.
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export async function fetchReceptionNoteLocks(branchId: string, date: string): Promise<string[]> {
  const { data, error } = await supabase.rpc('get_registration_note_locks', {
    p_branch_id: branchId,
    p_queue_date: date,
  });
  if (error) throw error;
  return data ?? [];
}

export async function setReceptionNoteLock(id: string, token: string, action: 'acquire' | 'renew' | 'release'): Promise<string | null> {
  const { data, error } = await supabase.rpc('set_registration_note_lock', {
    p_registration_id: id,
    p_token: token,
    p_action: action,
  });
  if (error) throw new Error('Chưa kiểm tra được khóa ghi chú. Kiểm tra kết nối và thử lại.');
  return typeof data === 'string' ? data : null;
}

export async function saveReceptionNote(id: string, note: string, expectedNote: string, lockToken?: string): Promise<string> {
  const value = note.trim();
  if (!id || value.length > 500) throw new Error('Ghi chú không được vượt quá 500 ký tự.');
  const { data, error } = await supabase.rpc('update_registration_reception_note', {
    p_registration_id: id,
    p_note: value,
    p_expected_note: expectedNote,
    ...(lockToken ? { p_lock_token: lockToken } : {}),
  });
  if (error) {
    if (error.code === 'PREVIEW_DATA_REQUIRED') {
      throw new Error('Ghi chú bản thử dùng số hoặc có chữ “thử”.');
    }
    if (error.message?.includes('NOTE_CHANGED')) {
      throw new ReceptionNoteConflictError('Ghi chú đã thay đổi kể từ khi bạn mở ô sửa.');
    }
    if (error.message === 'NOTE_LOCK_REQUIRED') {
      throw new ReceptionNoteLockError('Phiên sửa ghi chú đã hết hạn. Bản đang nhập vẫn được giữ.');
    }
    throw new Error('Chưa lưu được ghi chú. Kiểm tra kết nối và thử lại.');
  }
  if (typeof data !== 'string') throw new Error('Chưa xác nhận được ghi chú đã lưu. Vui lòng thử lại.');
  return data;
}
