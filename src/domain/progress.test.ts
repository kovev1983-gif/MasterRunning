import test from 'node:test';
import assert from 'node:assert/strict';
import type {Training} from './types.ts';
import {journal,personalRecords,consistency,progressTrend,riegel,forecastBases} from './progress.ts';
import {validPace,splits,finishCrossing,paceStatus} from './pace-plan.ts';
const run=(id:string,date:string,distanceM:number,durationSec:number|null,userId='me'):Training=>({id,date,distanceM,durationSec,userId,note:'',source:'manual'});
test('records and projections use the current runner’s dated whole workouts and reflect journal edits',()=>{
 const rows=[run('1','2024-02-28',5000,1500),run('2','2024-02-29',5000,1400),run('3','2024-03-02',10000,null),run('4','2024-03-03',5000,100),run('5','2024-03-01',1000,1,'other')];
 const own=journal(rows,'me','2024-03-02'),r=personalRecords(own);
 assert.equal(r.records[1].run?.id,'2');assert.equal(r.records[0].run,undefined);assert.equal(r.records[2].run,undefined);assert.equal(r.longest?.id,'3');assert.deepEqual(r.bestMonth,{month:'2024-02',distance:10000});
 assert.equal(forecastBases(own).length,2);assert.equal(riegel(5000,1500,5000),1500);assert.equal(riegel(5000,0,10000),null);
 assert.equal(personalRecords(own.filter(r=>r.id!=='2')).records[1].run?.id,'1');
});
test('consecutive running dates and calendar weeks handle duplicate days and year boundaries',()=>{
 const rows=['2024-12-28','2024-12-29','2024-12-30','2024-12-30','2025-01-06'].map((d,i)=>run(String(i),d,1000,300));
 assert.deepEqual(consistency(rows,'2025-01-07'),{days:{current:1,best:3},weeks:{current:3,best:3},active28:4});
 assert.equal(consistency(rows,'2025-01-21').weeks.current,0);
});
test('monthly comparison uses like-for-like days and speed uses timed distances only',()=>{
 const rows=[run('a','2024-02-05',1000,300),run('b','2024-02-20',7000,1000),run('c','2024-03-01',1000,null),run('d','2024-03-05',2000,500)];
 assert.equal(progressTrend(rows,'2024-03-05','month','distance').change,2000);
 assert.equal(progressTrend(rows,'2024-03-05','month','pace').change,-50);
 assert.equal(progressTrend([], '2024-03-05','week','pace').change,null);
});
test('variable race lengths finish on the exact target second including a fractional last kilometre',()=>{
 const plan={distanceM:2150,seconds:713};const marks=splits(plan);assert.deepEqual(marks.map(s=>s.metres),[1000,2000,2150]);assert.equal(marks[2].length,150);assert.equal(marks.at(-1)?.at,713);assert.equal(marks.reduce((n,s)=>n+s.lap,0),713);assert.equal(splits({distanceM:0,seconds:23}).length,0);assert.equal(validPace({distanceM:50,seconds:172801}),false);
 const target={distanceM:1000,seconds:300};assert.equal(paceStatus(target,500,165).side,'behind');assert.equal(paceStatus(target,500,140).side,'ahead');assert.equal(paceStatus(target,500,152).side,'level');
 const finish=finishCrossing(target,990,1010,295,305);assert.equal(finish,300);assert.equal(paceStatus(target,1200,390,finish).delta,0);
});
