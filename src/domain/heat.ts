export type Pixel = [number, number];

// Fixed counts keep a colour comparable between clubs, months and views of the map.
export const heatStops = [
  {runs: 1, rgb: [255, 219, 35], opacity: .66},
  {runs: 3, rgb: [255, 154, 14], opacity: .78},
  {runs: 6, rgb: [255, 78, 10], opacity: .89},
  {runs: 10, rgb: [255, 12, 18], opacity: .98},
] as const;
export const maxHeatRuns = heatStops[heatStops.length - 1].runs;
const stopPercent = (runs: number) => (runs - 1) * 100 / (maxHeatRuns - 1);
export const heatGradient = 'linear-gradient(90deg, ' +
  heatStops.map(s => 'rgb('+s.rgb.join(',')+') '+stopPercent(s.runs)+'%').join(', ') + ')';

export function heatInk(runs: number) {
  const count = Math.min(maxHeatRuns, Math.max(1, runs));
  const index = heatStops.findIndex(s => s.runs >= count);
  const upper = heatStops[index], lower = heatStops[Math.max(0,index-1)];
  const t = (count-lower.runs) / (upper.runs-lower.runs || 1);
  const rgb = lower.rgb.map((v,i) => Math.round(v+(upper.rgb[i]-v)*t));
  return {rgb, opacity: lower.opacity+(upper.opacity-lower.opacity)*t};
}

// Clip before walking the grid. A long segment outside the viewport must stay cheap.
function markSegment(a: Pixel, b: Pixel, box: readonly number[], step: number, seen: Set<string>) {
  const [x,y] = a, [nx,ny] = b, dx = nx-x, dy = ny-y;
  if (![x,y,nx,ny].every(Number.isFinite)) return;
  let enter = 0, exit = 1;
  for (const [p,q] of [[-dx,x-box[0]],[dx,box[2]-x],[-dy,y-box[1]],[dy,box[3]-y]]) {
    if (p === 0) {
      if (q < 0) return;
    } else if (p < 0) enter = Math.max(enter,q/p);
    else exit = Math.min(exit,q/p);
  }
  if (enter > exit) return;
  const x0 = x+dx*enter, y0 = y+dy*enter;
  let col = Math.floor(x0/step), row = Math.floor(y0/step);
  const lastCol = Math.floor((x+dx*exit)/step), lastRow = Math.floor((y+dy*exit)/step);
  const sx = Math.sign(dx), sy = Math.sign(dy);
  const strideX = dx ? step/Math.abs(dx) : Infinity, strideY = dy ? step/Math.abs(dy) : Infinity;
  let crossX = dx ? ((col+(sx>0?1:0))*step-x0)/dx : Infinity;
  let crossY = dy ? ((row+(sy>0?1:0))*step-y0)/dy : Infinity;
  seen.add(col+','+row);
  while (col !== lastCol || row !== lastRow) {
    const nextX = col === lastCol ? Infinity : crossX, nextY = row === lastRow ? Infinity : crossY;
    if (nextX <= nextY) { col += sx; crossX += strideX; }
    if (nextY <= nextX) { row += sy; crossY += strideY; }
    seen.add(col+','+row);
  }
}

export function heatCells(tracks: Pixel[][][], w: number, h: number, step=16, origin: Pixel=[0,0]) {
  const counts = new Map<string,number>();
  if (w<=0 || h<=0 || !Number.isFinite(step) || step<=0) return counts;
  const [left,top] = origin, box = [left-step,top-step,left+w+step,top+h+step];
  for (const track of tracks) {
    const seen = new Set<string>();
    for (const segment of track) {
      for (let i=1;i<segment.length;i++) markSegment(segment[i-1],segment[i],box,step,seen);
    }
    for (const cell of seen) counts.set(cell,(counts.get(cell)??0)+1);
  }
  return counts;
}
