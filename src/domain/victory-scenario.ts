import { contestForecast } from './contest-forecast.ts';
import type { Competition } from './types.ts';

type Forecast = ReturnType<typeof contestForecast>;

/** What-if for extra effort, in the same base units as a recorded training. */
export function victoryScenario(c: Competition, report: Forecast, teamId: string, extra = 0) {
  if (!report.canProject || (c.challengeMode ?? 'classic') !== 'classic' ||
      c.metric === 'pace' || c.metric === 'participation' || !Number.isFinite(extra) || extra < 0) return null;
  const team = report.table.find(row => row.id === teamId);
  if (team?.finish == null || team.value == null) return null;
  const rival = report.table.filter(row => row.id !== teamId && row.finish != null)
    .sort((a,b) => b.finish! - a.finish!)[0];
  if (!rival || rival.finish == null || rival.value == null) return null;
  const runners = c.aggregation === 'avg_active' ? (team.active ?? 0) : team.memberIds.length;
  if (!runners) return null;
  const divisor = c.aggregation === 'sum' ? 1 : runners;
  const days = report.duration - report.elapsed;
  const gap = rival.finish - team.finish;
  // Distance, duration and run counts are stored as whole metres, seconds and runs.
  // One unit more than the rival gives a strict lead, including an exact tie.
  const needed = gap < -1e-8 ? 0 : Math.max(1, Math.floor(gap * divisor + 1e-8) + 1);
  const projected = team.finish + extra / divisor;
  const margin = projected - rival.finish;
  const rank = 1 + report.table.filter(row => row.id !== team.id && row.finish != null && row.finish > projected + 1e-8).length;
  return {team, rival, runners, days, needed, perDay: needed / days, perRunnerDay: needed / days / runners,
    currentGap: Math.max(0, rival.value - team.value), projected, margin, rank,
    fixedActive: c.aggregation === 'avg_active', divisor};
}
