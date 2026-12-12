import test from 'node:test';
import assert from 'node:assert/strict';
import {distancePeriod,shiftDistancePeriod} from './distance-period.ts';
import type {Training} from './types.ts';
const run=(date:string,distanceM:number,durationSec:number|null):Training=>({date,distanceM,durationSec,source:'manual',userId:'me',note:'',id:date});
test('completed calendar months use the full previous month, including leap day',()=>{
  const data=[run('2024-01-31',5000,1500),run('2024-02-29',10000,3300),run('2024-03-02',1000,null)];
  const feb=distancePeriod('month',shiftDistancePeriod('month','2024-03-01',-1),'2024-03-03',data);
  assert.deepEqual(feb.range,{start:'2024-02-01',end:'2024-02-29'});assert.equal(feb.days.length,29);assert.equal(feb.days.at(-1)?.value,10000);
  assert.deepEqual(feb.current,{distance:10000,duration:3300,runs:1,timedRuns:1,pace:330});assert.equal(feb.trend,100);
  assert.equal(shiftDistancePeriod('month',feb.range.end,1),'2024-03-01');
});
test('weeks start Monday across New Year and the current period compares equal elapsed days',()=>{
  const rows=[run('2024-12-23',1000,300),run('2024-12-28',5000,1500),run('2024-12-30',2000,600),run('2025-01-04',3000,900)];
  const a=distancePeriod('week','2025-01-01','2025-01-01',rows);
  assert.deepEqual(a.range,{start:'2024-12-30',end:'2025-01-05'});assert.match(a.label,/2024.*2025/);assert.equal(a.current.distance,2000);assert.equal(a.trend,100);
  const future=distancePeriod('week',shiftDistancePeriod('week',a.range.start,1),'2025-01-01',rows);
  assert.equal(future.range.start,'2025-01-06');assert.equal(future.current.distance,0);assert.equal(future.trend,null);
});
test('columns combine two runs on the same day and leave rest and future dates empty',()=>{
  const w=distancePeriod('week','2026-12-10','2026-12-10',[run('2026-12-07',2100,null),run('2026-12-07',3000,null),run('2026-12-09',8250,2400),run('2026-12-11',15000,null)]);
  assert.deepEqual(w.days.map(d=>d.value),[5100,0,8250,0,0,0,0]);assert.equal(w.current.distance,13350);
});
