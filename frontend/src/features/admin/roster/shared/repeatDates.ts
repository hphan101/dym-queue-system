import { formatDisplayDate } from '../../shared/adminFormatters';
import { shiftIsoDate, type RepeatShiftResult } from '../data/rosterService';

export const REPEAT_MAX_DAYS = 92;

export interface RepeatRule {
  mode: 'none' | 'month' | 'date';
  until: string;
  /** 0 = Sunday, as in Date.getUTCDay(). */
  weekdays: number[];
  /** Single days switched against their weekday. */
  toggled: string[];
}

const weekdayOf = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay();

/** Last day of the month that is `offset` months after the date's own month. */
function endOfMonth(date: string, offset = 0): string {
  const [year, month] = date.split('-').map(Number);
  return new Date(Date.UTC(year, month + offset, 0)).toISOString().slice(0, 10);
}

export function defaultRepeatRule(date: string): RepeatRule {
  return {
    mode: 'none',
    until: endOfMonth(date, 1),
    weekdays: [...new Set([1, 2, 3, 4, 5, 6, weekdayOf(date)])],
    toggled: [],
  };
}

/** One line per reason, e.g. "báo bận hoặc nghỉ: 05/01, 06/01". */
export function describeSkipped(skipped: RepeatShiftResult['skipped']): string[] {
  const byReason = new Map<string, string[]>();
  for (const { date, reason } of skipped) {
    byReason.set(reason, [...(byReason.get(reason) ?? []), formatDisplayDate(date).slice(0, 5)]);
  }
  return Array.from(byReason, ([reason, days]) => `${reason}: ${days.join(', ')}`);
}

/** Every date the rule may touch: the day after `date` up to the chosen end, at most REPEAT_MAX_DAYS. */
export function getRepeatRange(date: string, rule: RepeatRule): string[] {
  if (rule.mode === 'none') return [];
  const until = rule.mode === 'month' ? endOfMonth(date) : rule.until;
  const range: string[] = [];
  for (let offset = 1; offset <= REPEAT_MAX_DAYS; offset++) {
    const next = shiftIsoDate(date, offset);
    if (next > until) break;
    range.push(next);
  }
  return range;
}

/** Dates that get the shift; the day being edited is saved on its own. */
export function getRepeatDates(date: string, rule: RepeatRule): string[] {
  return getRepeatRange(date, rule).filter(
    (day) => rule.weekdays.includes(weekdayOf(day)) !== rule.toggled.includes(day),
  );
}

/** Switching a weekday also clears the single-day changes made on it. */
export function toggleWeekday(rule: RepeatRule, weekday: number): RepeatRule {
  return {
    ...rule,
    weekdays: rule.weekdays.includes(weekday)
      ? rule.weekdays.filter((item) => item !== weekday)
      : [...rule.weekdays, weekday],
    toggled: rule.toggled.filter((day) => weekdayOf(day) !== weekday),
  };
}

export function toggleDay(rule: RepeatRule, day: string): RepeatRule {
  return {
    ...rule,
    toggled: rule.toggled.includes(day)
      ? rule.toggled.filter((item) => item !== day)
      : [...rule.toggled, day],
  };
}

/** Whole weeks, Monday to Sunday, from the opened day to the last date. */
export function getCalendarDays(date: string, lastDate: string): string[] {
  const days: string[] = [];
  let day = shiftIsoDate(date, -((weekdayOf(date) + 6) % 7));
  while (day <= lastDate || weekdayOf(day) !== 1) {
    days.push(day);
    day = shiftIsoDate(day, 1);
  }
  return days;
}
