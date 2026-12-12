export type RaceAction = 'ready' | 'unready' | 'start' | 'finish' | 'withdraw' | 'training';

export interface LiveRunner {
  id: string;
  name: string;
  self: boolean;
  startedAt: number | null;
  finishedAt: number | null;
  withdrawn: boolean;
  fromTraining: boolean;
}

export interface RaceRoom {
  serverNow: number;
  startsAt: number;
  endsAt: number;
  published: boolean;
  runners: LiveRunner[];
  teams: {name: string; people: number; finished: number}[];
  choices: {id: string; startedAt: number; distanceM: number; seconds: number}[];
}

export function racePhase(starts: number, ends: number, now: number) {
  return now < starts ? 'before' : now < ends ? 'open' : 'closed';
}

export function runnerState(runner: LiveRunner, ends: number, now: number) {
  if (runner.finishedAt !== null) return 'finished';
  if (runner.withdrawn) return 'withdrawn';
  if (now >= ends) return runner.startedAt === null ? 'absent' : 'expired';
  if (runner.startedAt === null) return 'registered';
  return now < runner.startedAt ? 'ready' : 'running';
}

export function elapsedSeconds(runner: LiveRunner, now: number) {
  if (runner.startedAt === null) return 0;
  return Math.max(0, Math.floor(((runner.finishedAt ?? now) - runner.startedAt) / 1000));
}

export function raceTime(seconds: number) {
  const total = Math.max(0, Math.floor(seconds));
  return [Math.floor(total/3600), Math.floor(total/60)%60, total%60]
    .map(n => String(n).padStart(2,'0')).join(':');
}
