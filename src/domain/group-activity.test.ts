import test from 'node:test';
import assert from 'node:assert/strict';
import { groupActivity } from './group-activity.ts';
import type { Training } from './types.ts';

const ids=['a','b','c','d','me'];
const users=ids.map(id=>({id,name:id}));
const run=(userId:string,date:string,distanceM:number):Training=>({id:'demo',userId,date,distanceM,durationSec:null,note:'',source:'manual'});

test('group totals use every member, including runners outside the four visible places',()=>{
  const demo=ids.map((id,i)=>run(id,'2026-12-07',1000*(5-i)));
  const g=groupActivity(ids,users,'week','2026-12-08',undefined,
    [...demo,run('a','2026-12-09',9000),run('me','2026-12-06',9000),run('other','2026-12-07',9000)]);
  assert.equal(g.distance,15000);
  assert.equal(g.active,5);
  assert.equal(g.runs,5);
  assert.deepEqual(g.rows.map(r=>r.rank),[1,2,3,5]);
  assert.equal(g.rows[3].share,1000/15000);
  assert.equal(g.ahead?.rank,4);
  assert.deepEqual(g.rows[3].values,[1000,0,0,0,0,0,0]);
});
test('a partial or missing history never creates a synthetic daily chart',()=>{
  const g=groupActivity(['a','b','me'],users,'month','2026-12-12',{
    a:{runs:2,distance:12000,dailyMetres:{'2026-12-01':5000}},b:{runs:1,distance:5000},
    me:{runs:2,distance:2000,dailyMetres:{'2026-12-07':900,'2026-12-08':1100}}
  },[run('me','2026-12-08',9000)]);
  assert.equal(g.distance,19000);
  assert.equal(g.rows[0].values,null);
  assert.equal(g.rows[1].values,null);
  assert.deepEqual(g.rows[2].values,[900,1100,0,0,0]);
  assert.equal(g.maximum,1100);
  const empty=groupActivity(['me'],users,'month','2026-02-28',undefined,[]);
  assert.equal(empty.rows[0].share,null);
  assert.equal(empty.participation,0);
  assert.equal(empty.bins.length,4);
});
