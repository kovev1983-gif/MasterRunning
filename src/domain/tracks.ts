import type { Track } from './types.ts';
export type Point = [number, number];
export function validPoint(p: Point) {
  return (
    Number.isFinite(p[0]) && Math.abs(p[0]) <= 90 && Number.isFinite(p[1]) && Math.abs(p[1]) <= 180
  );
}
export function metres(a: Point, b: Point) {
  const rad = Math.PI / 180;
  const h =
    Math.sin(((a[0] - b[0]) * rad) / 2) ** 2 +
    Math.cos(a[0] * rad) * Math.cos(b[0] * rad) * Math.sin(((a[1] - b[1]) * rad) / 2) ** 2;
  return 12_742_000 * Math.asin(Math.sqrt(Math.min(1, h)));
}
export function shortTrack(input: Track): Track {
  const segs = input.filter((s) => s.length > 1).slice(0, 64);
  const extras = segs.reduce((n, s) => n + s.length - 2, 0);
  const remaining = 512 - 2 * segs.length;
  return segs.map((s) => {
    const size = 2 + Math.floor((s.length - 2) * Math.min(1, remaining / Math.max(1, extras)));
    return Array.from({ length: size }, (_, i) => {
      const [lat, lon] = s[Math.round((i * (s.length - 1)) / (size - 1))];
      return [Number(lat.toFixed(5)), Number(lon.toFixed(5))] as Point;
    });
  });
}
