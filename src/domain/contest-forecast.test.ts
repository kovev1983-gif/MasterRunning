import test from 'node:test';
import assert from 'node:assert/strict';
import { contestForecast } from './contest-forecast.ts';
import type { Competition, Standing } from './types.ts';

const c: Competition = {id:'one',title:'Test',groupId:'g',groupIds:['g'],scope:'intra',
  basis:'team',metric:'distance',aggregation:'sum',start:'2026-12-01',end:'2026-12-10',memberSnapshots:{}};
const entry = (id:string,value:number|null,rank=1):Standing => ({id,name:id,memberIds:[id],rank,value});
const rows=[entry('west',20000),entry('east',12000,2)];
const day='2026-12-04';

test('linear projection uses elapsed calendar days including rest days',()=>{
  const report=contestForecast(c,rows,day);
  assert.equal(report.elapsed,4);
  assert.equal(report.duration,10);
  assert.deepEqual(report.table.map(r=>[r.daily,r.finish]),[[5000,50000],[3000,30000]]);
  assert.deepEqual(report.winners.map(w=>w.id),['west']);
  assert.equal(contestForecast(c,rows,c.start).elapsed,1);
  assert.equal(contestForecast(c,rows,c.end).canProject,false);
  assert.equal(contestForecast(c,rows,'2026-12-11').table[0].finish,20000);
});
test('never declare a winner without a qualifying score or before the start',()=>{
  assert.equal(contestForecast(c,[entry('a',0),entry('b',null)],day).winners.length,0);
  assert.equal(contestForecast(c,rows,'2026-11-30').table[0].finish,null);
  assert.equal(contestForecast({...c,cancelled:true},rows,day).winners.length,0);
  assert.equal(contestForecast({...c,scope:'inter',teams:[]},rows,day).winners.length,0);
  assert.equal(contestForecast(c,[entry('a',2100),entry('b',2100)],day).winners.length,2);
});
test('pace is held steady, runs round to whole counts, participation cannot exceed 100%',()=>{
  const pace=contestForecast({...c,metric:'pace'},[entry('a',305),entry('b',300)],day);
  assert.equal(pace.winners[0].id,'b');
  assert.equal(pace.table[0].finish,305);
  assert.equal(contestForecast({...c,metric:'runs'},[entry('a',3)],day).table[0].finish,8);
  assert.equal(contestForecast({...c,metric:'runs',aggregation:'avg_participant'},[entry('a',3)],day).table[0].finish,7.5);
  const share=contestForecast({...c,metric:'participation'},[entry('a',80),entry('b',50)],day);
  assert.equal(share.table[0].finish,100);
  assert.equal(share.winners.length,2);
});
test('shared goals project a joint finish, first-to-target separates official and estimated dates',()=>{
  const first={...c,challengeMode:'first' as const,target:30000};
  const result=contestForecast(first,rows,day);
  assert.equal(result.table[0].targetDate,'2026-12-06');
  assert.equal(result.table[1].targetDate,'2026-12-10');
  assert.equal(result.winners[0].id,'west');
  assert.equal(contestForecast({...first,target:100000},rows,day).winners.length,0);
  const locked=contestForecast({...first,challengeResult:{actual:32000,reached:'2026-12-02',winners:['east']}},rows,day);
  assert.equal(locked.winners[0].id,'east');
  const together=contestForecast({...c,challengeMode:'shared',target:40000},rows,day);
  assert.equal(together.shared?.finish,80000);
  assert.equal(together.shared?.targetDate,'2026-12-05');
  assert.equal(together.winners.length,0);
});
