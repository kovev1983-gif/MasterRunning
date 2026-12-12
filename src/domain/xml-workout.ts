import { tr } from './i18n.ts';
import type { ImportedRun, Track } from './types';
import { metres, validPoint, shortTrack, type Point } from './tracks';
const children = (e: Element, n: string) => Array.from(e.children).filter((c) => c.localName === n);
const child = (e: Element, n: string) => children(e, n)[0];
const val = (e: Element, n: string) => child(e, n)?.textContent?.trim() || '';
function coordinate(v: string | null) {
  return v?.trim() ? Number(v) : NaN;
}
function instant(v: string) {
  return /(?:Z|[+-]\d{2}:?\d{2})$/i.test(v) ? Date.parse(v) / 1000 : NaN;
}
type Sample = { p: Point; t: number };
function checked(run: ImportedRun) {
  if (!Number.isInteger(run.start) || run.start < 631065600 || run.start > Date.now() / 1000 + 300)
    throw Error(
      tr('Нужен трек с датой и временем старта. Маршрут без времени можно открыть на карте.'),
    );
  if (!Number.isInteger(run.distanceM) || run.distanceM < 1 || run.distanceM > 1e6)
    throw Error(tr('Нет корректной дистанции пробежки'));
  if (
    run.durationSec !== null &&
    (!Number.isInteger(run.durationSec) || run.durationSec < 1 || run.durationSec > 172800)
  )
    throw Error(tr('Проверь длительность тренировки'));
  return run;
}
export function workoutXml(text: string) {
  if (text.length > 4 * 1024 * 1024 || /<!\s*(?:DOCTYPE|ENTITY)\b/i.test(text))
    throw Error(tr('Выбери обычный GPX или TCX до 4 МБ'));
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length) throw Error(tr('Файл XML повреждён'));
  return doc.documentElement;
}
function gpxSamples(root: Element): Sample[][] {
  const parse = (el: Element, n: string) =>
    children(el, n)
      .map((p) => ({
        p: [coordinate(p.getAttribute('lat')), coordinate(p.getAttribute('lon'))] as Point,
        t: instant(val(p, 'time')),
      }))
      .filter((v) => validPoint(v.p));
  if (root.localName === 'gpx')
    return children(root, 'trk')
      .flatMap((t) => children(t, 'trkseg').map((s) => parse(s, 'trkpt')))
      .concat(children(root, 'rte').map((r) => parse(r, 'rtept')));
  return [];
}
export function routeOnlyGpx(text: string): Track {
  const route = shortTrack(gpxSamples(workoutXml(text)).map((seg) => seg.map((v) => v.p)));
  if (!route.length) throw Error(tr('В GPX нет маршрута с координатами'));
  return route;
}
export function xmlRuns(text: string, vendor: string): ImportedRun[] {
  const root = workoutXml(text);
  if (root.localName === 'gpx') {
    const tracks = children(root, 'trk');
    if (!tracks.length) throw Error(tr('Это план маршрута. Его можно открыть на карте'));
    if (tracks.length > 50) throw Error(tr('Выбери до 50 пробежек'));
    return tracks.map((trk) => {
      const sport = val(trk, 'type');
      if (/cycl|hik|walk|swim|bik|езда|ходьб|плаван/i.test(sport))
        throw Error(tr('В файле указан другой вид спорта'));
      let distance = 0,
        duration = 0,
        start = NaN;
      const points: Track = [];
      for (const seg of children(trk, 'trkseg')) {
        const samples = children(seg, 'trkpt')
          .map((e) => ({
            p: [coordinate(e.getAttribute('lat')), coordinate(e.getAttribute('lon'))] as Point,
            t: instant(val(e, 'time')),
          }))
          .filter((v) => validPoint(v.p));
        if (samples.length < 2) continue;
        const first = samples[0].t,
          last = samples[samples.length - 1].t;
        if (!Number.isFinite(first) || !Number.isFinite(last) || last <= first)
          throw Error(tr('GPX без времени пробежки можно открыть на карте'));
        if (!Number.isFinite(start)) start = first;
        duration += last - first;
        samples.slice(1).forEach((s, i) => {
          distance += metres(samples[i].p, s.p);
        });
        points.push(samples.map((s) => s.p));
      }
      return checked({
        vendor,
        start: Math.floor(start),
        distanceM: Math.round(distance),
        durationSec: Math.round(duration),
        route: shortTrack(points),
      });
    });
  }
  if (root.localName !== 'TrainingCenterDatabase')
    throw Error(tr('Поддерживаются файлы FIT, GPX и TCX'));
  const all = children(root, 'Activities')
    .flatMap((a) => children(a, 'Activity'))
    .filter((a) => a.getAttribute('Sport')?.toLowerCase() === 'running');
  if (!all.length || all.length > 50) throw Error(tr('Выбери файл с 1–50 беговыми тренировками'));
  return all.map((a) => {
    const laps = children(a, 'Lap');
    const start = instant(laps[0]?.getAttribute('StartTime') || val(a, 'Id'));
    let distance = 0,
      seconds = 0;
    const segments: Track = [];
    for (const l of laps) {
      distance += Number(val(l, 'DistanceMeters'));
      seconds += Number(val(l, 'TotalTimeSeconds'));
      for (const t of children(l, 'Track'))
        segments.push(
          children(t, 'Trackpoint').flatMap((p) => {
            const el = child(p, 'Position');
            if (!el) return [];
            const pair: Point = [
              coordinate(val(el, 'LatitudeDegrees')),
              coordinate(val(el, 'LongitudeDegrees')),
            ];
            return validPoint(pair) ? [pair] : [];
          }),
        );
    }
    const route = shortTrack(segments);
    return checked({
      vendor,
      start: Math.floor(start),
      distanceM: Math.round(distance),
      durationSec: seconds ? Math.round(seconds) : null,
      ...(route.length ? { route } : {}),
    });
  });
}
