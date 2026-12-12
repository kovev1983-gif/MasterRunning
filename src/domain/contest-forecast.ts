import { addDays, dateValue, DAY_MS } from './analytics.ts';
import { contestPhase, winnersFor } from './contest-lifecycle.ts';
import type { Competition, Standing } from './types.ts';

export function contestForecast(c: Competition, rows: Standing[], today: string) {
  const phase = contestPhase(c, today);
  const dates = (from: string, to: string) => Math.round((+dateValue(to) - +dateValue(from)) / DAY_MS) + 1;
  const duration = Math.max(1, dates(c.start, c.end));
  const elapsed = Math.max(0, Math.min(duration, dates(c.start, today)));
  const completed = !c.cancelled && (phase === 'finished' || (phase === 'archived' && today > c.end));
  const active = phase === 'active';
  const canProject = active && elapsed > 0 && elapsed < duration;
  const target = c.target ?? 0;
  const mode = c.challengeMode ?? 'classic';
  const result = c.challengeResult;
  const reached = (mode === 'first' || mode === 'shared') && !!result?.reached;
  function estimate(score: number | null) {
    if (score == null || (!active && !completed) || !Number.isFinite(score)) {
      return { daily: null, finish: null, targetDate: null };
    }
    const daily = c.metric === 'pace' || !elapsed ? null : score / elapsed;
    let finish = daily == null || !canProject ? score : daily * duration;
    if (c.metric === 'participation') finish = Math.min(finish, 100);
    if (c.metric === 'runs' && c.aggregation === 'sum') finish = Math.round(finish);
    // A first-to-target competition is decided by the first calendar day
    // the target is met. A projected tie must never replace an official winner.
    const days = target > 0 && daily && daily > 0 ? Math.ceil(target / daily - 1e-9) : null;
    const targetDate = days && days <= duration && !completed && !reached && score < target
      ? addDays(c.start, days - 1) : null;
    return { daily, finish, targetDate };
  }
  const table = rows.map(r => ({ ...r, ...estimate(r.value) }));
  const shared = mode === 'shared' ? estimate(result?.actual ?? rows.reduce((n,r) => n + (r.value ?? 0),0)) : null;
  const valid = table.filter(row => row.finish != null && row.finish > 0);
  let winners: Standing[] = [];
  if (completed || reached) winners = winnersFor(c, rows);
  else if (active && valid.length) {
    if (mode === 'first') {
      const first = valid.map(r => r.targetDate).filter((d): d is string => !!d).sort()[0];
      if (first) winners = valid.filter(r => r.targetDate === first);
    } else if (mode === 'classic') {
      const best = valid.reduce((a,r) => c.metric === 'pace' ? Math.min(a,r.finish!) : Math.max(a,r.finish!),valid[0].finish!);
      winners = valid.filter(r => Math.abs(r.finish! - best) < 1e-6);
    }
  }
  return {phase, duration, elapsed, completed, active, canProject, reached, target, shared,
    table, winners, hasScores: valid.length > 0};
}
