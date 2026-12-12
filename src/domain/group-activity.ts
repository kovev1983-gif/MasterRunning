import { addDays, bounds, dateValue, DAY_MS, rankRows, SELF_ID } from './analytics.ts';
import type { Training, Runner } from './types.ts';

type Period = 'week' | 'month';
type DailyTotal = { distance: number; runs: number; dailyMetres?: Record<string, number> };

// A week uses seven calendar days. A month uses blocks of seven days from
// the first of the month, with a shorter final block if needed.
export function groupActivity(
  ids: string[], users: Pick<Runner, 'id' | 'name'>[], period: Period, today: string,
  stats: Record<string, DailyTotal> | undefined, demo: Training[],
) {
  const { start, end } = bounds(period, today);
  const step = period === 'week' ? 1 : 7;
  const length = Math.round((+dateValue(end) - +dateValue(start)) / DAY_MS) + 1;
  const bins = Array.from({length: Math.ceil(length / step)}, (_, i) => ({
    start: addDays(start, i * step),
    end: addDays(start, Math.min(length - 1, (i + 1) * step - 1)),
  }));
  const members = [...new Set(ids)];
  const totals = new Map<string, DailyTotal>();
  for (const id of members) {
    totals.set(id, stats?.[id] ?? {distance: 0, runs: 0, dailyMetres: {}});
  }
  // The local demo has no server snapshot. Never add local rows to server totals.
  if (!stats) for (const t of demo) {
    const row = totals.get(t.userId);
    if (!row || t.date < start || t.date > today || !(t.distanceM > 0)) continue;
    row.distance += t.distanceM;
    row.runs++;
    const days = row.dailyMetres!;
    days[t.date] = (days[t.date] ?? 0) + t.distanceM;
  }
  const names = new Map(users.map(u => [u.id, u.name]));
  const ranking = rankRows(members.map(id => ({
    id, name: names.get(id) ?? id, value: totals.get(id)!.distance, memberIds: [id],
  })), 'distance');
  const distance = ranking.reduce((n,r) => n + (r.value ?? 0), 0);
  const active = ranking.filter(r => (r.value ?? 0) > 0).length;
  const runs = [...totals.values()].reduce((n, r) => n + r.runs, 0);
  const mine = ranking.find(r => r.id === SELF_ID);
  const ahead = mine && ranking.filter(r => r.rank < mine.rank).at(-1);
  const featured = ranking.slice(0, 4);
  if (mine && !featured.includes(mine)) featured[3] = mine;
  let maximum = 0;
  const rows = featured.map(row => {
    const metres = row.value ?? 0;
    const days = totals.get(row.id)!.dailyMetres;
    const values = bins.map(() => 0);
    for (const [date, value] of Object.entries(days ?? {})) {
      if (date < start || date > today) continue;
      const index = bins.findIndex(bin => bin.start <= date && bin.end >= date);
      if (index >= 0) values[index] += value;
    }
    // Private entries can count towards the existing leaderboard, but a daily
    // chart must never invent their dates or show a misleading partial history.
    const complete = values.reduce((a, b) => a + b, 0) === metres;
    if (complete) maximum = Math.max(maximum, ...values);
    return {...row, share: distance ? metres / distance : null, values: complete ? values : null};
  });
  return { active, runs, distance, size: members.length, mine, ahead, bins, rows, maximum,
    participation: members.length ? active / members.length : 0 };
}
