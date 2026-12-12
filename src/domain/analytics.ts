import { tr, locale, language } from './i18n.ts';
import type { Aggregation, Goal, ContestMetric, Metric, Period, Training } from './types.ts';

export const SELF_ID = 'me';
export const DAY_MS = 86_400_000;
export const metricLabels: Record<Metric, string> = {
  get distance() { return tr('Дистанция'); },
  get duration() { return tr('Время'); },
  get pace() { return tr('Темп'); },
  get runs() { return tr('Пробежки'); },
};
export const contestMetricLabels: Record<ContestMetric, string> = {
  get distance() { return metricLabels.distance; },
  get duration() { return metricLabels.duration; },
  get pace() { return metricLabels.pace; },
  get runs() { return metricLabels.runs; },
  get participation() { return tr('Доля вышедших'); },
};
export const periodLabels: Record<Period, string> = { get week() { return tr('Неделя'); }, get month() { return tr('Месяц'); }, get year() { return tr('Год'); } };

// Calendar dates are handled at noon UTC, independently of device time zone / DST.
export function dateValue(date: string): Date {
  return new Date(`${date}T12:00:00Z`);
}
export function isoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}
export function todayInMoscow(now = new Date()): string {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Moscow' }).format(now);
}
export function addDays(date: string, days: number): string {
  const value = dateValue(date);
  value.setUTCDate(value.getUTCDate() + days);
  return isoDate(value);
}
export function bounds(period: Period, today: string): { start: string; end: string } {
  const date = dateValue(today);
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth();
  if (period === 'year') return { start: `${year}-01-01`, end: `${year}-12-31` };
  if (period === 'month')
    return {
      start: isoDate(new Date(Date.UTC(year, month, 1, 12))),
      end: isoDate(new Date(Date.UTC(year, month + 1, 0, 12))),
    };
  const offset = (date.getUTCDay() + 6) % 7;
  const start = addDays(today, -offset);
  return { start, end: addDays(start, 6) };
}

export function validDate(value: string): boolean {
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(dateValue(value).getTime()) &&
    isoDate(dateValue(value)) === value
  );
}

export function inRange(
  trainings: Training[],
  start: string,
  end: string,
  userIds?: string[],
): Training[] {
  const ids = userIds ? new Set(userIds) : null;
  return trainings.filter(
    (t) => t.distanceM > 0 && t.date >= start && t.date <= end && (!ids || ids.has(t.userId)),
  );
}

export interface Totals {
  distance: number;
  duration: number;
  pace: number | null;
  runs: number;
  timedRuns: number;
}
export function totals(trainings: Training[]): Totals {
  const rows = trainings.filter((t) => Number.isFinite(t.distanceM) && t.distanceM > 0);
  const timed = rows.filter(
    (t) => t.durationSec !== null && Number.isFinite(t.durationSec) && t.durationSec > 0,
  );
  const duration = timed.reduce((sum, t) => sum + (t.durationSec ?? 0), 0);
  const timedDistance = timed.reduce((sum, t) => sum + t.distanceM, 0);
  return {
    distance: rows.reduce((sum, t) => sum + t.distanceM, 0),
    duration,
    pace: timedDistance ? duration / (timedDistance / 1000) : null,
    runs: rows.length,
    timedRuns: timed.length,
  };
}

export function aggregate(
  trainings: Training[],
  metric: ContestMetric,
  mode: Aggregation,
  memberIds: string[],
): number | null {
  const scoped = trainings.filter((t) => memberIds.includes(t.userId));
  if(metric==='participation')return memberIds.length?100*new Set(scoped.map(t=>t.userId)).size/new Set(memberIds).size:0;
  const value = totals(scoped)[metric];
  if (value === null || metric === 'pace' || mode === 'sum') return value;
  const denominator =
    mode === 'avg_participant'
      ? new Set(memberIds).size
      : new Set(scoped.filter((t) => t.distanceM > 0).map((t) => t.userId)).size;
  return denominator ? value / denominator : 0;
}

export interface RankRow {
  active?:number;
  id: string;
  name: string;
  value: number | null;
  rank: number;
  memberIds: string[];
}
export function rankRows(rows: Omit<RankRow, 'rank'>[], metric: ContestMetric): RankRow[] {
  const sorted = [...rows].sort((a, b) => {
    if (a.value === null) return b.value === null ? a.name.localeCompare(b.name, 'ru') : 1;
    if (b.value === null) return -1;
    const difference = metric === 'pace' ? a.value - b.value : b.value - a.value;
    return difference || a.name.localeCompare(b.name, 'ru');
  });
  let rank = 0;
  return sorted.map((row, index) => {
    if (
      index === 0 ||
      row.value === null ||
      sorted[index - 1].value === null ||
      Math.abs((row.value ?? 0) - (sorted[index - 1].value ?? 0)) > 1e-6
    )
      rank = index + 1;
    return { ...row, rank };
  });
}

export function forecast(goal: Goal, trainings: Training[], today: string) {
  const { start, end } = bounds(goal.period, today);
  const actual = goal.groupId ? (goal.actual ?? 0) : totals(inRange(trainings, start, today))[goal.metric];
  const elapsedDays =
    Math.round((dateValue(today).getTime() - dateValue(start).getTime()) / DAY_MS) + 1;
  const totalDays =
    Math.round((dateValue(end).getTime() - dateValue(start).getTime()) / DAY_MS) + 1;
  const projected = (actual / elapsedDays) * totalDays;
  const ratio = projected / goal.target;
  const status: 'complete' | 'behind' | 'ahead' | 'ontrack' =
    actual >= goal.target ? 'complete' : ratio < 0.9 ? 'behind' : ratio > 1.1 ? 'ahead' : 'ontrack';
  return {
    actual,
    projected,
    status,
    remaining: Math.max(0, goal.target - actual),
    progress: Math.min(100, (actual / goal.target) * 100),
    elapsedDays,
    totalDays,
  };
}

export function numberRu(value: number, maxDecimals = 1): string {
  return new Intl.NumberFormat(locale, { maximumFractionDigits: maxDecimals }).format(value);
}
export function durationLabel(seconds: number): string {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  return hours ? `${hours}${tr(' ч ')}${minutes}${(language === 'en' ? ' min' : ' м')}` : `${minutes}${tr(' мин')}`;
}
export function paceLabel(seconds: number | null): string {
  if (seconds === null) return '—';
  const rounded = Math.round(seconds);
  return `${Math.floor(rounded / 60)}:${String(rounded % 60).padStart(2, '0')}`;
}
export function valueLabel(metric: ContestMetric, value: number | null, withUnit = true): string {
  if (value === null) return '—';
  if(metric==='participation')return numberRu(value,1)+(withUnit?'%':'');
  if (metric === 'distance') return `${numberRu(value / 1000)}${withUnit ? tr(' км') : ''}`;
  if (metric === 'duration') return durationLabel(value);
  if (metric === 'pace') return `${paceLabel(value)}${withUnit ? tr(' /км') : ''}`;
  return `${numberRu(value)}${withUnit ? ' ' + pluralRuns(value) : ''}`;
}
export function pluralRuns(value: number): string {
  if (language === 'en') return value === 1 ? 'run' : 'runs';
  if (!Number.isInteger(value)) return tr('пробежки');
  const hundred = value % 100;
  const ten = value % 10;
  return hundred >= 11 && hundred <= 14
    ? tr('пробежек')
    : ten === 1
      ? tr('пробежка')
      : ten >= 2 && ten <= 4
        ? tr('пробежки')
        : tr('пробежек');
}
export function displayDate(
  date: string,
  options: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' },
): string {
  return dateValue(date)
    .toLocaleDateString(locale, { ...options, timeZone: 'UTC' })
    .replace(/\s?г\.$/, '');
}
export function parseDuration(value: string): number | null {
  if (!value.trim()) return null;
  const parts = value.trim().split(':');
  if (parts.length < 2 || parts.length > 3 || parts.some((p) => !/^\d{1,3}$/.test(p)))
    throw new Error(tr('Введите время в формате мм:сс или чч:мм:сс'));
  const nums = parts.map(Number);
  if (nums.at(-1)! >= 60 || (parts.length === 3 && nums[1] >= 60))
    throw new Error(tr('Минуты и секунды должны быть меньше 60'));
  const seconds = nums.reduce((sum, n) => sum * 60 + n, 0);
  if (seconds <= 0 || seconds > 172800)
    throw new Error(tr('Время должно быть больше нуля и не больше 48 часов'));
  return seconds;
}
export function durationInput(seconds: number | null): string {
  if (seconds === null) return '';
  return seconds >= 3600
    ? `${Math.floor(seconds / 3600)}:${String(Math.floor((seconds % 3600) / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`
    : `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

// Provisional rules for the mockup only. Production thresholds are versioned on the server.
export function levelInfo(earnedRuns: number) {
  const xp = earnedRuns * 100;
  const level = Math.min(99, Math.floor(earnedRuns / 5) + 1);
  return {
    xp,
    level,
    nextXp: level === 99 ? xp : level * 500,
    progress: level === 99 ? 100 : ((earnedRuns % 5) / 5) * 100,
  };
}
