import { useQuery } from '@tanstack/react-query';
import { DatePicker } from '@/components/ui/date-picker';
import { FieldLegend, FieldSet } from '@/components/ui/field';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { formatDisplayDate } from '../../shared/adminFormatters';
import { repeatClinicShift, shiftIsoDate, type RepeatShiftInput } from '../data/rosterService';
import {
  describeSkipped, getCalendarDays, getRepeatRange, REPEAT_MAX_DAYS, toggleDay, toggleWeekday, type RepeatRule,
} from './repeatDates';
import './repeatShift.css';

const WEEKDAYS = [
  [1, 'T2', 'Thứ 2'], [2, 'T3', 'Thứ 3'], [3, 'T4', 'Thứ 4'], [4, 'T5', 'Thứ 5'],
  [5, 'T6', 'Thứ 6'], [6, 'T7', 'Thứ 7'], [0, 'CN', 'Chủ nhật'],
] as const;

export function RepeatShiftField({ date, rule, onChange, shift }: {
  date: string;
  rule: RepeatRule;
  onChange: (rule: RepeatRule) => void;
  /** personnelId is empty until someone is picked. */
  shift: RepeatShiftInput;
}) {
  const { dates, personnelId } = shift;
  const range = getRepeatRange(date, rule);
  // Checks the whole range once, so switching days on the calendar needs no further request.
  const preview = useQuery({
    queryKey: ['roster-repeat-preview', shift.branch, shift.roomId, personnelId, shift.startMinute, shift.endMinute, date, range.at(-1)],
    queryFn: () => repeatClinicShift({ ...shift, dates: range }, true),
    enabled: Boolean(personnelId) && range.length > 0 && shift.endMinute > shift.startMinute,
    staleTime: 0,
    gcTime: 0,
    retry: false,
  });
  const chosen = new Set(dates);
  const blocked = new Map(preview.data?.skipped.map((item) => [item.date, item.reason]));
  const skipped = preview.data?.skipped.filter((item) => chosen.has(item.date)) ?? [];
  const addedCount = dates.length - skipped.length;

  return (
    <FieldSet className="gap-2">
      <FieldLegend variant="label" className="mb-2">Lặp lại</FieldLegend>
      <Tabs value={rule.mode} onValueChange={(mode) => onChange({ ...rule, mode: mode as RepeatRule['mode'], toggled: [] })}>
        <TabsList aria-label="Lặp lại ca trực" className="dym-assignment-shift-tabs">
          <TabsTrigger value="none">Một ngày</TabsTrigger>
          <TabsTrigger value="month">Hết tháng</TabsTrigger>
          <TabsTrigger value="date">Đến ngày</TabsTrigger>
        </TabsList>
      </Tabs>
      {rule.mode !== 'none' && (
        <>
          {rule.mode === 'date' && (
            <DatePicker
              value={rule.until}
              onChange={(until) => onChange({ ...rule, until })}
              ariaLabel={`Lặp lại đến ngày ${formatDisplayDate(rule.until)}`}
              className="h-10 w-full justify-start text-sm max-sm:h-11"
            />
          )}
          {range.length > 0 && (
            <div className="dym-repeat-calendar">
              <div className="dym-repeat-row" role="group" aria-label="Chọn theo thứ">
                {WEEKDAYS.map(([weekday, label, name]) => (
                  <button key={weekday} type="button" className="dym-repeat-weekday" aria-label={`Tất cả ${name}`}
                    aria-pressed={rule.weekdays.includes(weekday)}
                    onClick={() => onChange(toggleWeekday(rule, weekday))}>
                    {label}
                  </button>
                ))}
              </div>
              <div className="dym-repeat-row dym-repeat-days" role="group" aria-label="Chọn từng ngày">
                {getCalendarDays(date, range[range.length - 1]).map((day, index) => {
                  const [, month, dayOfMonth] = day.split('-').map(Number);
                  const label = index === 0 || dayOfMonth === 1 ? `${dayOfMonth}/${month}` : dayOfMonth;
                  const inRange = day > date && day <= range[range.length - 1];
                  const selected = chosen.has(day);
                  const reason = blocked.get(day);
                  const state = day === date ? 'current' : !inRange ? 'outside' : !selected ? 'off' : reason ? 'skipped' : 'added';
                  const status = { current: 'ngày đang mở', outside: 'ngoài khoảng lặp', off: 'không chọn', skipped: `bỏ qua, ${reason}`, added: 'sẽ thêm ca' }[state];
                  return (
                    <button key={day} type="button" className="dym-repeat-day" data-state={state}
                      disabled={!inRange} aria-pressed={inRange ? selected : undefined}
                      aria-label={`${formatDisplayDate(day)}, ${status}`}
                      title={reason && inRange ? `${formatDisplayDate(day).slice(0, 5)}: ${reason}` : undefined}
                      onClick={() => onChange(toggleDay(rule, day))}>
                      {label}
                    </button>
                  );
                })}
              </div>
              <div className="dym-repeat-legend" aria-hidden="true">
                <span><i data-state="current" />Đang mở</span>
                <span><i data-state="added" />Có ca</span>
                <span><i data-state="skipped" />Bỏ qua</span>
              </div>
            </div>
          )}
          <div className="min-h-10 break-words text-sm text-muted-foreground" role="status">
            {rule.mode === 'date' && rule.until > shiftIsoDate(date, REPEAT_MAX_DAYS) && (
              <p>Mỗi lần lặp tối đa 3 tháng, đến {formatDisplayDate(shiftIsoDate(date, REPEAT_MAX_DAYS))}</p>
            )}
            {!range.length ? <p>Không còn ngày nào để lặp. Hãy chọn Đến ngày và đổi ngày kết thúc.</p>
              : !dates.length ? <p>Bấm vào thứ hoặc ngày trên lịch để chọn</p>
              : !personnelId ? <p>Đang chọn {dates.length} ngày. Chọn nhân sự để kiểm tra trùng lịch.</p>
              : preview.isError ? <p className="text-destructive">Chưa kiểm tra được lịch trùng. {preview.error.message}</p>
              : !preview.data ? <p>Đang kiểm tra lịch…</p>
              : (
                <>
                  <p className="text-foreground">
                    {addedCount ? `Thêm ${addedCount} ca ngoài ngày đang mở` : 'Không thêm được ca nào ngoài ngày đang mở'}
                    {skipped.length > 0 && `, bỏ qua ${skipped.length} ngày`}
                  </p>
                  {skipped.length > 0 && (
                    <ul className="tabular-nums">
                      {describeSkipped(skipped).map((line) => (
                        <li key={line} className="first-letter:uppercase">{line}</li>
                      ))}
                    </ul>
                  )}
                </>
              )}
          </div>
          <p className="text-xs text-muted-foreground">Phụ cấp và ghi chú ca chỉ lưu ở ngày đang mở</p>
        </>
      )}
    </FieldSet>
  );
}
