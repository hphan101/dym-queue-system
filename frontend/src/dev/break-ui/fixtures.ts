import { getInsiteWeekDates } from '../../features/admin/roster/clinic/insiteWeek';
import { calculateClinicShiftCost } from '../../features/admin/roster/data/shiftTime';
import type {
  ClinicRoom, DailyRoomOverride, MedicalPersonnel, PersonnelRoleType, RosterAssignment, RosterSchedule, ShiftPeriod,
} from '../../features/admin/roster/data/types';
import { getTodayInVietnam } from '../../lib/date';

export const DATA_STATES = [
  ['demo', 'Dữ liệu đẹp'],
  ['worst', 'Xấu nhất'],
  ['empty', 'Trống'],
  ['one', 'Một dòng'],
  ['huge', 'Rất nhiều'],
] as const;
export type DataState = (typeof DATA_STATES)[number][0];

const today = getTodayInVietnam();
const week = getInsiteWeekDates(today);
const STAMP = '2026-01-01T00:00:00Z';

type Shift = [start: number, end: number] | ShiftPeriod;

function createDataset() {
  const personnel: MedicalPersonnel[] = [];
  const rooms: ClinicRoom[] = [];
  const overrides: DailyRoomOverride[] = [];
  const schedules: RosterSchedule[] = [];
  const assignments: RosterAssignment[] = [];

  const person = (full_name: string, role_type: PersonnelRoleType, personnel_code: string, fixed_cost: number, extra: Partial<MedicalPersonnel> = {}) => {
    const item: MedicalPersonnel = {
      id: `p${personnel.length + 1}`, personnel_code, full_name, role_type, fixed_cost,
      identity_number: '', practicing_certificate: '', specialties: [], phone_number: '', email: '',
      is_full_time: false, is_active: true, created_at: STAMP, updated_at: STAMP, ...extra,
    };
    personnel.push(item);
    return item;
  };
  const room = (room_name: string) => {
    const item: ClinicRoom = {
      id: `r${rooms.length + 1}`, branch_code: 'q1', room_name, display_order: rooms.length * 10,
      doctor_specialty: null, is_active: true, inactive_from: null, created_at: STAMP,
    };
    rooms.push(item);
    return item;
  };
  const schedule = (id: string, schedule_date: string, extra: Partial<RosterSchedule> = {}) => {
    const item: RosterSchedule = {
      id, schedule_date, schedule_type: 'insite', branch_code: 'q1', campaign_code: null, company_name: '',
      contact_person: '', company_address: '', sales_person: '', departure_address: '', notes: '',
      provisional_cost: 0, default_allowance: 0, position_list: [], position_order_mode: 'manual', room_notes: {},
      created_at: STAMP, updated_at: STAMP, ...extra,
    };
    schedules.push(item);
    return item;
  };
  const assign = (
    target: RosterSchedule, place: ClinicRoom | DailyRoomOverride | string, who: MedicalPersonnel, shift: Shift,
    extra: Partial<RosterAssignment> = {},
  ) => {
    const timed = typeof shift !== 'string';
    const base = timed ? calculateClinicShiftCost(who.fixed_cost, shift[0], shift[1]) : who.fixed_cost;
    const isRoom = typeof place !== 'string' && 'room_name' in place;
    assignments.push({
      id: `a${assignments.length + 1}`, schedule_id: target.id, personnel_id: who.id,
      room_id: isRoom ? place.id : null,
      daily_override_id: typeof place !== 'string' && !isRoom ? place.id : null,
      position_label: typeof place === 'string' ? place : 'room_name' in place ? place.room_name : place.custom_room_name,
      shift_period: timed ? 'FULL' : shift,
      start_minute: timed ? shift[0] : null, end_minute: timed ? shift[1] : null,
      day_rate_snapshot: timed ? who.fixed_cost : null,
      base_cost_snapshot: base, allowance_cost: 0, total_cost: base, note: '',
      sort_order: assignments.length, created_at: STAMP, ...extra,
    });
  };
  const dailyRoom = (schedule_date: string, custom_room_name: string) => {
    const item: DailyRoomOverride = {
      id: `o${overrides.length + 1}`, schedule_date, branch_code: 'q1', override_type: 'add', room_id: null,
      custom_room_name, display_order: 500, created_at: STAMP,
    };
    overrides.push(item);
    return item;
  };
  return { personnel, rooms, overrides, schedules, assignments, person, room, schedule, assign, dailyRoom };
}
export type Dataset = Omit<ReturnType<typeof createDataset>, 'person' | 'room' | 'schedule' | 'assign' | 'dailyRoom'>;

const DAY: Shift = [465, 1005];

function demo() {
  const d = createDataset();
  const lan = d.person('Trần Thị Lan', 'doctor', 'BS-001', 1_500_000);
  const minh = d.person('Lê Văn Minh', 'nurse', 'DD-001', 600_000);
  const hoa = d.person('Phạm Thu Hoa', 'technician', 'KTV-001', 700_000);
  const noi = d.room('Khám nội');
  const mau = d.room('Lấy máu');
  for (const date of week) {
    const day = d.schedule(`s-${date}`, date);
    d.assign(day, noi, lan, 'FULL');
    d.assign(day, mau, minh, 'FULL');
  }
  const camp = d.schedule('c1', today, {
    schedule_type: 'onsite_exam', campaign_code: `DOAN-${today.replace(/-/g, '')}-01`, company_name: 'Công ty ABC',
    contact_person: 'Chị Mai', company_address: 'Quận 1', sales_person: 'Anh Nam', departure_address: 'D1',
    position_list: ['Khám nội', 'Siêu âm'],
  });
  d.assign(camp, 'Khám nội', hoa, 'FULL');
  return d;
}

function worst() {
  const d = createDataset();
  const longName = d.person('Công Tằng Tôn Nữ Thị Phương Khánh Quỳnh', 'doctor', 'BS-SAN-NGOAITRU-0012', 12_500_000);
  const short = d.person('An', 'nurse', 'DD-1', 1);
  const han1 = d.person('Nguyễn Thị Ngọc Hân', 'nurse', 'DD-014', 600_000);
  const han2 = d.person('Nguyễn Thị Ngọc Hân', 'nurse', 'DD-041', 650_000);
  const foreign = d.person('Aleksandra Wiśniewska-Kowalczyk', 'doctor', 'BS-NN-003', 25_000_000);
  const caps = d.person('TRẦN ĐỖ NGUYỄN HOÀNG THIÊN KIM', 'technician', 'KTV-007', 0, { is_full_time: true });
  const ethnic = d.person("H'Nhung Niê Kdăm", 'ctv', 'CTV-120', 450_000);
  const chinese = d.person('王秀英', 'ctv', 'CTV-121', 800_000);
  const left = d.person('Đặng Hoàng Bảo Trân (đã nghỉ việc 12/2026)', 'technician', 'KTV-002', 700_000, { is_active: false });

  const san = d.room('Khám Sản Phụ khoa & Siêu âm thai 4D – Tầng 2, Khu B (cạnh thang máy số 3)');
  const x = d.room('X');
  const tim = d.room('Nội tổng quát – Tim mạch – Điện tâm đồ gắng sức');
  const lab = d.room('Lấy máu');
  d.room('Phòng chưa có ai');
  for (const date of week) {
    const isToday = date === today;
    const day = d.schedule(`s-${date}`, date, {
      provisional_cost: isToday ? 1_000_000_000_000 : 1_250_000_000,
      room_notes: isToday ? {
        [`room:${san.id}`]: 'Máy siêu âm số 2 đang bảo trì, chuyển khách sang phòng 2.04.\nBS Quỳnh về sớm lúc 15h30.\nHướng dẫn: https://drive.example.com/file/d/1A2b3C4d5E6f7G8h9I0jKlMnOpQrStUvWxYz-huong-dan-chuyen-phong/view?usp=sharing',
        [`room:${x.id}`]: 'Ưu tiên khách có hẹn trước. '.repeat(18).trim().slice(0, 500),
        [`room:${lab.id}`]: 'OK',
      } : {},
    });
    d.assign(day, san, longName, DAY, { allowance_cost: 1_250_000, note: 'Khách VIP 9h' });
    d.assign(day, san, han1, [465, 480]);
    d.assign(day, san, han2, [480, 540]);
    d.assign(day, tim, foreign, DAY);
    d.assign(day, tim, caps, [600, 735]);
    d.assign(day, lab, short, [360, 420]);
    d.assign(day, lab, ethnic, [1020, 1260]);
    d.assign(day, lab, chinese, 'AM');
    d.assign(day, lab, left, 'PM');
    // "Sao chép từ hôm qua" creates a new temporary room every day.
    d.assign(day, d.dailyRoom(date, 'Phòng tiêm lưu động'), short, [780, 900]);
  }

  const code = today.replace(/-/g, '');
  const company = 'Công ty TNHH Một Thành Viên Thương Mại Dịch Vụ Xuất Nhập Khẩu Thiết Bị Y Tế Đại Phát Miền Nam – Chi nhánh KCN VSIP II-A';
  const hc = d.schedule('c1', today, {
    schedule_type: 'onsite_exam', campaign_code: `DOAN-${code}-01`, company_name: company, campaign_group_id: 'g1',
    contact_person: 'Chị Trần Thị Mỹ Linh (HR) – 0909 000 111, dự phòng anh Quân 0909 000 222',
    company_address: 'Lô A12-A14, Đường số 6, KCN VSIP II-A, Phường Vĩnh Tân, TP Tân Uyên, Bình Dương – vào cổng số 3',
    sales_person: 'Nguyễn Hoàng Phương Thảo Vy', departure_address: 'D7 – hầm B2, tập trung 05:15',
    default_allowance: 350_000, provisional_cost: 1_250_000_000,
    notes: 'Bản đồ: https://maps.example.com/place/KCN+VSIP+II-A/@11.0953728,106.7198464,17z/data=!3m1!4b1!4m6!3m5!1s0x3174d1 Mang theo 2 máy X-quang; cổng số 3 chỉ mở từ 05:45.',
    position_list: [
      'Khám Sản Phụ khoa, siêu âm thai và tư vấn kết quả (bàn 1, dành cho nhân viên nữ trên 35 tuổi)',
      'X', 'Đo huyết áp & Sinh hiệu', 'Điều phối đoàn khám',
    ],
  });
  d.assign(hc, hc.position_list[0], longName, 'PM', { allowance_cost: 350_000 });
  d.assign(hc, hc.position_list[0], foreign, 'AM', { allowance_cost: 350_000 });
  d.assign(hc, 'X', short, 'AM');
  for (const who of [han1, han2, caps, ethnic, chinese]) d.assign(hc, 'Đo huyết áp & Sinh hiệu', who, 'FULL', { allowance_cost: 350_000 });
  const targets = Array.from({ length: 12 }, (_, index) => ({
    ...hc, id: `t${index}`, schedule_date: `2027-01-${String(index + 4).padStart(2, '0')}`,
  }));
  d.schedule('c2', today, {
    schedule_type: 'setup', campaign_code: `DOAN-${code}-01-SETUP`, company_name: company,
    setup_onsite_ids: targets.map(({ id }) => id), setup_targets: targets,
  });
  d.schedule('c3', today, { schedule_type: 'blood_draw', campaign_code: `DOAN-${code}-02`, company_name: 'A' });
  return d;
}

function one() {
  const d = createDataset();
  const who = d.person('An', 'doctor', 'BS-001', 1_500_000);
  const place = d.room('X');
  d.assign(d.schedule(`s-${today}`, today), place, who, DAY);
  const camp = d.schedule('c1', today, {
    schedule_type: 'onsite_exam', campaign_code: 'DOAN-1', company_name: 'A', position_list: ['X'],
  });
  d.assign(camp, 'X', d.person('J', 'nurse', 'DD-001', 600_000), 'FULL');
  return d;
}

function huge() {
  const d = createDataset();
  const family = ['Nguyễn', 'Trần', 'Lê', 'Phạm', 'Huỳnh'];
  const given = ['Ngọc Hân', 'Minh Khôi', 'Bảo Trân', 'Quốc Việt', 'Thanh Thảo', 'Gia Bảo', 'Kim Ngân'];
  const roles: PersonnelRoleType[] = ['doctor', 'nurse', 'technician', 'ctv'];
  for (let i = 0; i < 300; i++) {
    d.person(`${family[i % 5]} Thị ${given[i % 7]}`, roles[i % 4], `NS-${String(i + 1).padStart(3, '0')}`, 500_000 + i * 5_000);
  }
  for (let i = 0; i < 40; i++) d.room(`Phòng khám số ${i + 1}`);
  for (const date of week) {
    const day = d.schedule(`s-${date}`, date);
    for (let i = 0; i < 160; i++) d.assign(day, d.rooms[Math.floor(i / 4)], d.personnel[i], DAY);
  }
  for (let i = 0; i < 40; i++) {
    const camp = d.schedule(`c${i + 1}`, today, {
      schedule_type: 'onsite_exam', campaign_code: `DOAN-${i + 1}`, company_name: `Công ty Cổ phần số ${i + 1}`,
      position_list: Array.from({ length: i ? 4 : 100 }, (_, index) => `Bàn khám ${index + 1}`),
    });
    if (!i) for (let j = 0; j < 100; j++) d.assign(camp, `Bàn khám ${j + 1}`, d.personnel[160 + j], 'FULL');
  }
  return d;
}

export function buildDataset(state: DataState): Dataset {
  return { demo, worst, one, huge, empty: createDataset }[state]();
}
