import { tr } from './i18n.ts';
export const moscowZone = 'Europe/Moscow';
const formatters = new Map<string, Intl.DateTimeFormat>();

export function wallTime(instant: Date, zone: string) {
  let formatter = formatters.get(zone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-GB', {
      timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    });
    if (formatters.size < 512) formatters.set(zone, formatter);
  }
  const parts = Object.fromEntries(formatter.formatToParts(instant).map(p => [p.type, p.value]));
  return {date: parts.year+'-'+parts.month+'-'+parts.day, time: parts.hour+':'+parts.minute};
}

// Match the entered wall clock, including positive offsets across midnight and DST changes.
export function startInstant(date: string, time: string, zone: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time) ||
      typeof zone !== 'string' || !zone || zone.length > 80) return null;
  const guess = Date.parse(date+'T'+time+':00Z');
  if (!Number.isFinite(guess)) return null;
  const matches: number[] = [];
  try {
    for (const shift of [-86400000, 86400000]) {
      const sample = guess + shift, wall = wallTime(new Date(sample), zone);
      const offset = Date.parse(wall.date+'T'+wall.time+':00Z') - sample;
      const candidate = guess - offset, check = wallTime(new Date(candidate), zone);
      if (check.date === date && check.time === time) matches.push(candidate);
    }
  } catch { return null; }
  return matches.length ? new Date(Math.min(...matches)) : null;
}

type EventClock = {date: string; time: string; timeZone?: string; onlineMinutes?: number};
export function eventClock(event: EventClock, deviceZone = Intl.DateTimeFormat().resolvedOptions().timeZone) {
  const zone = event.timeZone || moscowZone;
  const instant = new Date(event.date+'T'+event.time.slice(0,5)+':00+03:00');
  const local = wallTime(instant, zone), device = wallTime(instant, deviceZone);
  if (event.onlineMinutes) return {...device,label:tr('у тебя'),clock:device.time+tr(' у тебя'),other:''};
  const label = zone === moscowZone ? tr('МСК') : tr('местное');
  const other = device.time === local.time && device.date === local.date ? '' :
    device.time+(device.date === local.date ? '' : ' · '+device.date.slice(8)+'.'+device.date.slice(5,7))+tr(' у тебя');
  return {...local, label, clock: local.time+' '+label, other};
}
