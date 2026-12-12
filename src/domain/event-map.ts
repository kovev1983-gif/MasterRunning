import type { Track } from './types';
export type EventLine = { id: string; name: string; userId: string; route: Track };
export function lineColor(userId: string) {
  const n = Array.from(userId).reduce((a, b) => (a * 31 + b.charCodeAt(0)) | 0, 0);
  return ['#9747b0', '#086eac', '#a6491b', '#00846a', '#c23358', '#6154be'][Math.abs(n) % 6];
}
