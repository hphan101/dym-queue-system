// Answers every request the roster pages make from an in-memory fixture. Nothing here reaches Supabase:
// other origins are answered below, and break-ui.html also forbids them with connect-src 'self'.
import { buildDataset, DATA_STATES, type DataState } from './fixtures';

const params = () => new URLSearchParams(window.location.search);

export function readDataState(): DataState {
  const value = params().get('data');
  return DATA_STATES.find(([key]) => key === value)?.[0] ?? 'worst';
}

let dataset = buildDataset(readDataState());
export function loadDataState(state: DataState) {
  dataset = buildDataset(state);
}

// A separate session store, so a real sign-in in this tab is neither used nor changed.
const memory = new Map<string, string>();
Object.defineProperty(window, 'sessionStorage', {
  configurable: true,
  value: {
    getItem: (key: string) => memory.get(key) ?? null,
    setItem: (key: string, value: string) => void memory.set(key, String(value)),
    removeItem: (key: string) => void memory.delete(key),
    clear: () => memory.clear(),
    key: (index: number) => [...memory.keys()][index] ?? null,
    get length() { return memory.size; },
  } satisfies Storage,
});
const user = { id: 'break-ui', aud: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' };
memory.set('dym-staff-auth', JSON.stringify({
  access_token: 'break-ui', refresh_token: 'break-ui', token_type: 'bearer', expires_in: 86400 * 365,
  expires_at: Math.floor(Date.now() / 1000) + 86400 * 365, user,
}));

// Sidebar links point at the real app ("/?page=…"); keep them on this page.
for (const method of ['pushState', 'replaceState'] as const) {
  const original = window.history[method].bind(window.history);
  window.history[method] = (state, unused, target) => {
    const next = new URL(String(target ?? window.location.href), window.location.href);
    next.pathname = '/break-ui.html';
    if (!next.searchParams.has('data')) next.searchParams.set('data', readDataState());
    original(state, unused, next);
  };
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

function matches(value: unknown, rule: string): boolean {
  const [, operator, operand] = /^(\w+)\.(.*)$/s.exec(rule) ?? [];
  const text = String(value);
  if (operator === 'eq') return text === operand;
  if (operator === 'neq') return text !== operand;
  if (operator === 'gte') return text >= operand;
  if (operator === 'lte') return text <= operand;
  if (operator === 'in') return operand.slice(1, -1).split(',').map((item) => item.replace(/^"|"$/g, '')).includes(text);
  return true;
}

export async function answer(request: Request): Promise<Response> {
  const url = new URL(request.url);
  if (url.pathname.endsWith('/auth/v1/user')) return json(user);
  const rpc = /\/rest\/v1\/rpc\/(\w+)$/.exec(url.pathname)?.[1];
  if (rpc) {
    const body = request.method === 'POST' ? await request.json().catch(() => ({})) : {};
    if (rpc === 'repeat_clinic_shift' && body.p_preview) {
      const reasons = ['báo bận hoặc nghỉ', 'đã có ca trùng giờ', 'phòng không mở'];
      const dates = body.p_dates as string[];
      return json({
        added: dates.filter((_, index) => index % 2),
        skipped: dates.filter((_, index) => index % 2 === 0).map((date, index) => ({ date, reason: reasons[index % 3] })),
      });
    }
    if (rpc === 'delete_clinic_shift_from' && body.p_preview) return json(27);
    if (rpc.startsWith('get_')) return json([]);
  }
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return json({ code: '42501', message: 'Trang thử không lưu dữ liệu.' }, 403);
  }
  const table = /\/rest\/v1\/(\w+)$/.exec(url.pathname)?.[1] ?? '';
  const tables: Record<string, object[]> = {
    profiles: [{ user_id: user.id, role: 'admin', is_active: true, can_edit_roster_history: false }],
    medical_personnel: dataset.personnel,
    clinic_rooms: dataset.rooms,
    roster_daily_room_overrides: dataset.overrides,
    roster_schedules: dataset.schedules,
    roster_assignments: dataset.assignments,
  };
  let rows = tables[table] ?? [];
  for (const [column, rule] of url.searchParams) {
    if (['select', 'order', 'offset', 'limit'].includes(column)) continue;
    rows = rows.filter((row) => matches((row as Record<string, unknown>)[column], rule));
  }
  const offset = Number(url.searchParams.get('offset') ?? 0);
  rows = rows.slice(offset, offset + Number(url.searchParams.get('limit') ?? 1000));
  return json(request.headers.get('Accept')?.includes('pgrst.object') ? rows[0] ?? null : rows);
}

const realFetch = window.fetch.bind(window);
window.fetch = async (input, init) => {
  const request = new Request(input, init);
  return new URL(request.url).origin === window.location.origin && !/\/(rest|auth|functions)\/v1\//.test(request.url)
    ? realFetch(request)
    : answer(request);
};
