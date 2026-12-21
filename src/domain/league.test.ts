import {test} from 'node:test';
import assert from 'node:assert/strict';
import {assignLeagueDivisions, followingLeagueMonth, leagueMonthEnd} from './league.ts';

const actual=['a','b','c','d','e','f'];
test('qualification and rollover keep neighboring divisions competitive',()=>{
  assert.deepEqual([...assignLeagueDivisions(actual,[],3).values()],[1,1,1,1,1,1]);
  const first=actual.map((groupId,i)=>({groupId,division:1,rank:i+1,score:100-i*10}));
  const divisions=assignLeagueDivisions(actual,first,3);
  assert.deepEqual([...divisions.values()],[1,1,2,2,3,3]);
  const season=actual.map((groupId,i)=>({groupId,division:divisions.get(groupId)!,rank:i%2+1,score:100-i*10}));
  const next=assignLeagueDivisions(actual,season,3);
  assert.equal(next.get('b'),2);assert.equal(next.get('c'),1);
  assert.equal(next.get('d'),3);assert.equal(next.get('e'),2);
  assert.equal(next.get('a'),1);assert.equal(next.get('f'),3);
  assert.equal(followingLeagueMonth('2026-12-01'),'2027-01-01');
  assert.equal(leagueMonthEnd('2028-02-01'),'2028-02-29');
});
test('a tied top and tied bottom do not arbitrarily swap divisions',()=>{
  const previous=[{groupId:'a',division:1,rank:1,score:10},{groupId:'b',division:1,rank:1,score:10},{groupId:'c',division:2,rank:1,score:9},{groupId:'d',division:2,rank:1,score:9}];
  const next=assignLeagueDivisions(['a','b','c','d'],previous,2);
  assert.equal(next.get('a'),1);assert.equal(next.get('b'),1);assert.equal(next.get('c'),2);assert.equal(next.get('d'),2);
});
