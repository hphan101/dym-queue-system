import { supabase } from '@/lib/supabaseClient';

export const AUDIT_LOG_PAGE_SIZE = 100;

export const AUDIT_CATEGORIES = {
  all: 'Tất cả',
  staff: 'Tài khoản nhân viên',
  registration: 'Hồ sơ đăng ký',
  queue: 'Gọi số',
  roster: 'Lịch trực',
} as const;
export type AuditCategory = keyof typeof AUDIT_CATEGORIES;

const ACTION_LABELS: Record<string, string> = {
  'staff.created': 'Tạo tài khoản',
  'staff.updated': 'Sửa tài khoản',
  'staff.locked': 'Khóa tài khoản',
  'staff.unlocked': 'Mở khóa tài khoản',
  'staff.password_reset': 'Đặt lại mật khẩu',
  'staff.deleted': 'Xóa tài khoản',
  'registration.details_viewed': 'Xem hồ sơ',
  'registration.details_updated': 'Sửa hồ sơ',
  'registration.customer_details_updated': 'Sửa thông tin khách',
  'registration.medical_history_updated': 'Sửa tiền sử bệnh',
  'registration.note_updated': 'Sửa ghi chú lễ tân',
  'registration.checked_in': 'Xác nhận có mặt',
  'registration.check_in_reverted': 'Hủy xác nhận có mặt',
  'queue.called_next': 'Gọi số tiếp theo',
  'queue.recalled': 'Gọi lại số',
  'queue.returned_to_waiting': 'Trả số về hàng chờ',
  'roster.assignment_replaced': 'Đổi người trực',
};

export interface AuditLogRow {
  id: number;
  created_at: string;
  actor_id: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  branch_id: string | null;
  metadata: Record<string, unknown> | null;
}

export interface AuditLogEntry {
  id: number;
  createdAt: string;
  actor: string;
  action: string;
  branch: string;
  target: string;
}

export function formatAuditLog(
  row: AuditLogRow,
  staffNames: Map<string, string>,
  branchCodes: Map<string, string>,
): AuditLogEntry {
  const metadata = row.metadata ?? {};
  const queueNumber = metadata.queue_number;
  let target = '—';
  if (row.entity_type === 'profile' && row.entity_id) {
    target = staffNames.get(row.entity_id) ?? String(metadata.display_name ?? 'Tài khoản đã xóa');
  } else if (queueNumber !== undefined && queueNumber !== null) {
    target = `Số ${String(queueNumber).padStart(3, '0')}`;
  } else if (metadata.from_name || metadata.to_name) {
    target = `${String(metadata.from_name ?? '?')} → ${String(metadata.to_name ?? '?')}`;
  }
  return {
    id: row.id,
    createdAt: row.created_at,
    actor: row.actor_id
      ? staffNames.get(row.actor_id) ?? String(metadata.actor_name ?? 'Tài khoản đã xóa')
      : 'Hệ thống',
    action: ACTION_LABELS[row.action] ?? row.action,
    branch: (row.branch_id && branchCodes.get(row.branch_id)?.toUpperCase()) || '—',
    target,
  };
}

export interface AuditLogFilter {
  category: AuditCategory;
  /** Inclusive dates in Vietnam time, YYYY-MM-DD; empty means unbounded. */
  from: string;
  to: string;
}

const DAY_MS = 86_400_000;
// Vietnam has no daylight saving, so a fixed +07:00 offset marks its midnight.
const vietnamMidnight = (date: string) => new Date(`${date}T00:00:00+07:00`);

export async function fetchAuditLogs(
  { category, from, to }: AuditLogFilter,
  beforeId?: number,
): Promise<{ rows: AuditLogRow[]; branchCodes: Map<string, string>; hasMore: boolean }> {
  // Ids only grow, so paging by id never skips or repeats rows written while reading.
  let query = supabase
    .from('audit_logs')
    .select('id, created_at, actor_id, action, entity_type, entity_id, branch_id, metadata')
    .order('id', { ascending: false })
    .limit(AUDIT_LOG_PAGE_SIZE);
  if (category !== 'all') query = query.like('action', `${category}.%`);
  if (from) query = query.gte('created_at', vietnamMidnight(from).toISOString());
  if (to) query = query.lt('created_at', new Date(vietnamMidnight(to).getTime() + DAY_MS).toISOString());
  if (beforeId !== undefined) query = query.lt('id', beforeId);
  const [logs, branches] = await Promise.all([query, supabase.from('branches').select('id, code')]);
  if (logs.error) throw new Error('Không tải được nhật ký thao tác. Vui lòng thử lại.');
  const rows = (logs.data ?? []) as AuditLogRow[];
  return {
    rows,
    branchCodes: new Map(((branches.data ?? []) as Array<{ id: string; code: string }>).map((b) => [b.id, b.code])),
    hasMore: rows.length === AUDIT_LOG_PAGE_SIZE,
  };
}
