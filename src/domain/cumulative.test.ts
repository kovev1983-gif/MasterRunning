import test from 'node:test';
import assert from 'node:assert/strict';
import {chartValue,dailyWindow,niceCeiling,personalCumulative,sampleDates,teamSeries} from './cumulative.ts';
import type {Competition} from './types.ts';
test('distance carries through a rest day, resets per period and leaves future days blank',()=>{
  const d=['01','02','03','04'].map((n,i)=>({date:'2026-12-'+n,value:[3000,0,7000,1000][i]}));
  assert.deepEqual(personalCumulative(d,'2026-12-03').map(x=>x.value),[3000,3000,10000,null]);
  assert.deepEqual(personalCumulative(d.slice(2),'2026-12-03').map(x=>x.value),[7000,null]);
});
test('calendar samples include both boundaries, leap day and uniformly spaced dates on long intervals',()=>{
  assert.deepEqual(sampleDates('2024-02-28','2024-03-01'),['2024-02-28','2024-02-29','2024-03-01']);
  assert.deepEqual(sampleDates('2026-12-08','2026-12-07'),[]);assert.deepEqual(sampleDates('2026-12-07','2026-12-07'),['2026-12-07']);
  const r=sampleDates('2026-01-01','2026-12-31');assert.equal(r.length,31);assert.equal(new Set(r).size,31);assert.equal(r[0],'2026-01-01');assert.equal(r.at(-1),'2026-12-31');
  for(const n of [0,0.00021,.5,160,3175,7000,1e6])assert.ok(niceCeiling(n)>=n);
  assert.equal(niceCeiling(11200),12000);assert.equal(niceCeiling(45465),50000);assert.equal(niceCeiling(1),1);
});
test('scheduled camps label my team before scores exist and do not disclose individual member IDs',()=>{
  const c={prestartTeams:[{id:'west',name:'Запад',own:true},{id:'east',name:'Восток',own:false}]} as Competition;
  assert.deepEqual(teamSeries(c,[],'me'),c.prestartTeams);
});
test('readouts distinguish one metre, partial kilometres, timed seconds and an unknown pace',()=>{
  assert.equal(chartValue('distance',1),'0,001 км');assert.equal(chartValue('distance',750),'0,75 км');
  assert.equal(chartValue('duration',42),'42 с');assert.match(chartValue('duration',91),/31 с$/);assert.equal(chartValue('pace',null),'—');
});
test('daily pages display all dates in short races and every calendar day of a selected month in long ones',()=>{
  assert.deepEqual(dailyWindow('2026-12-10','2026-12-09','').dates,[]);
  const short=dailyWindow('2024-02-20','2024-03-15','2024-02');assert.equal(short.paged,false);assert.equal(short.dates.length,25);
  const feb=dailyWindow('2024-01-30','2024-03-04','2024-02');assert.equal(feb.paged,true);assert.equal(feb.dates.length,29);assert.equal(feb.dates[0],'2024-02-01');assert.equal(feb.dates.at(-1),'2024-02-29');
  assert.deepEqual(dailyWindow('2024-01-30','2024-03-04','2024-01').dates,['2024-01-30','2024-01-31']);
  assert.equal(dailyWindow('2024-01-30','2024-03-04','2099-12').dates[0],'2024-03-01');
});
