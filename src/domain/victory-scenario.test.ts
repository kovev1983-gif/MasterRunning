import {test} from 'node:test';
import assert from 'node:assert/strict';
import {contestForecast} from './contest-forecast.ts';
import {victoryScenario} from './victory-scenario.ts';
import type {Competition,Standing} from './types.ts';

const c={id:'east-west',title:'East–West',groupId:'g',groupIds:['g'],scope:'intra',metric:'distance',aggregation:'sum',start:'2026-11-01',end:'2026-11-30'} as Competition;
const rows:Standing[]=[{id:'east',name:'East',memberIds:['e1','e2'],rank:1,value:286000,active:2},{id:'west',name:'West',memberIds:['w1','w2','w3'],rank:2,value:273000,active:2}];
test('victory scenario counts extra effort once, tests strict ties, and distributes burden per runner',()=>{
  const report=contestForecast(c,rows,'2026-11-23');
  const plan=victoryScenario(c,report,'west')!;
  assert.equal(plan.days,7);assert.equal(plan.runners,3);assert.equal(plan.currentGap,13000);
  assert.ok(plan.needed>13000);
  assert.ok(victoryScenario(c,report,'west',plan.needed)!.margin>0);
  assert.ok(victoryScenario(c,report,'west',plan.needed-1)!.margin<=0);
  assert.equal(victoryScenario(c,report,'west',5000)!.projected,plan.projected+5000);
  assert.equal(plan.perRunnerDay,plan.needed/7/3);
  const equal=contestForecast(c,[rows[0],{...rows[1],value:rows[0].value}], '2026-11-23');
  assert.equal(victoryScenario(c,equal,'west')!.needed,1);
});
test('averages use the roster divisor; pace, completed or first-to-target races do not show misleading what-ifs',()=>{
  const average={...c,aggregation:'avg_participant'} as Competition;
  const report=contestForecast(average,rows,'2026-11-23');
  const baseline=victoryScenario(average,report,'west')!;
  assert.equal(victoryScenario(average,report,'west',6000)!.projected,baseline.projected+2000);
  assert.equal(victoryScenario(c,contestForecast(c,rows,c.end),'west'),null);
  assert.equal(victoryScenario({...c,metric:'pace'},report,'west'),null);
  assert.equal(victoryScenario({...c,challengeMode:'first'},report,'west'),null);
});
