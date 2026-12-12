import test from 'node:test';
import assert from 'node:assert/strict';
import {raceComparison} from './contest-board.ts';
import type {Standing} from './types.ts';
const side=(name:string,value:number|null,rank:number,mine=false):Standing=>({id:name,name,rank,value,memberIds:mine?['me']:[],active:value?1:0});
test('team board reports each side of a distance gap, exact ties, and no result before scoring',()=>{
  const west=side('Запад',7000,1),east=side('Восток',3000,2,true);
  assert.equal(raceComparison([east,west],'distance','me').headline,'Запад впереди на 4 км');
  assert.equal(raceComparison([west,east],'distance','me').personal,'До лидера · 4 км');
  assert.match(raceComparison([west,{...east,value:7000,rank:1}],'distance','me').personal,/делит первое/);
  assert.equal(raceComparison([side('Запад',0,1),side('Восток',0,1)],'distance','me').leaders.length,0);
});
test('pace is ranked fastest first and gaps use seconds per kilometre',()=>{
  const v=raceComparison([side('Запад',330,2,true),side('Восток',320,1),side('Юг',null,3)],'pace','me');
  assert.equal(v.headline,'Восток впереди на 10 с/км');assert.equal(v.personal,'До лидера · 10 с/км');
});

import {rankContributors} from './contest-board.ts';
test('rank and share refer to the selected team and ties share a place',()=>{
 const member=(name:string,weight:number)=>({name,mine:false,weight,value:weight});
 const rows=rankContributors([member('Ева',5),member('Кира',0),member('Ира',5),member('Олег',10)]);
 assert.deepEqual(rows.map(r=>[r.rank,r.share]),[[1,50],[2,25],[2,25]]);assert.deepEqual(rankContributors([]),[]);
});
