import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID as id} from 'node:crypto';
import {openDatabase} from './database.mjs';
import {applyChange,snapshot,groupRoutes} from './workspace.mjs';
import {registrationInvite} from './invitations.mjs';
import {activityMap} from './activity-map.mjs';
import {todayInMoscow,addDays} from '../src/domain/analytics.ts';
import {placeSearch} from './map-places.mjs';
import {DatabaseSync} from 'node:sqlite';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

async function setup(t){
 const db=await openDatabase();t.after(()=>db.close());
 const ids=[id(),id(),id(),id()], [a,b,c,x]=ids;
 for(const u of ids)await db.query('INSERT INTO accounts(id,login,login_key,email,email_key,password_hash,name) VALUES($1,$1,$1,$1,$1,$1,$1)',[u]);
 const act=(u,c)=>applyChange(db,u,id(),c),g=id(),h=id();
 await act(a,{type:'group.create',id:g,name:'Набережная',description:''});
 await act(a,{type:'group.create',id:h,name:'Вторая группа',description:'',private:true});
 await act(b,{type:'group.join.open',id:g});
 await db.query('INSERT INTO memberships(group_id,user_id) VALUES($1,$2)',[h,c]);
 return {db,act,g,h,a,b,c,x};
}
test('workout audiences, group switching and reversible profile privacy apply to all map readers',async t=>{
 const {db,act,g,h,a,b,c,x}=await setup(t),day=todayInMoscow(),geo={lat:55.731,lon:37.604};
 const run=async(u,audience)=>{const k=id();await act(u,{type:'training.save',id:k,date:day,distanceM:3200,durationSec:1100,note:'',startPoint:geo,...(audience?{mapAudience:audience}:{})});return 't-'+k};
 const world=await run(b),group=await run(b,'group'),hidden=await run(b,'private'),other=await run(c,'all');
 const keys=async(u,scope,club)=>new Set((await activityMap(db,u,new URLSearchParams({scope,date:day,period:'month',...(club?{club}:{})}))).rows.map(r=>r.key));
 assert.deepEqual(await keys(a,'group',g),new Set([world,group]));assert.deepEqual(await keys(a,'group',h),new Set([other]));
 assert.deepEqual(await keys(b,'mine'),new Set([world,group,hidden]));assert.deepEqual(await keys(x,'all'),new Set([world,other]));
 await assert.rejects(keys(x,'group',g),{status:403});
 await act(b,{type:'map.privacy',hidden:true});assert.deepEqual(await keys(a,'group',g),new Set());assert.deepEqual(await groupRoutes(db,a,g),[]);
 const next=await run(b);assert.deepEqual(await keys(x,'all'),new Set([other]));assert.equal((await snapshot(db,b)).state.hideMapRuns,true);
 await act(b,{type:'map.privacy',hidden:false});assert.deepEqual(await keys(a,'group',g),new Set([world,group,next]));assert.deepEqual(await keys(x,'all'),new Set([world,next,other]));
});
test('heat reads only full eligible routes for the selected club and dates, including on the owner’s own screen',async t=>{
 const {db,act,a,b,c,x,g,h}=await setup(t),day=todayInMoscow();
 const path=JSON.stringify([[[55.73,37.60],[55.731,37.601]]]);
 async function run(u,audience,when=day,route=path,vendor=null){
   const k=id();await act(u,{type:'training.save',id:k,date:when,distanceM:1400,durationSec:600,note:'',mapAudience:audience});
   await db.query('UPDATE trainings SET route=$2::jsonb,import_vendor=$3,import_start=CASE WHEN $3::text IS NULL THEN NULL ELSE 100 END,import_distance_m=CASE WHEN $3::text IS NULL THEN NULL ELSE 1400 END WHERE id=$1',[k,route,vendor]);
   return 't-'+k;
 }
 const shared=await run(b,'group'),personal=await run(b,'private'),world=await run(a,'all'),different=await run(c,'group');
 await run(b,'all',day,null);await run(b,'all',day,path,'strava');await run(b,'group',addDays(day,-40));
 const heat=async(viewer,scope,club)=>new Set((await activityMap(db,viewer,new URLSearchParams({scope,period:'week',date:day,heat:'1',...(club?{club}:{})}))).rows.map(r=>r.key));
 assert.deepEqual(await heat(b,'mine'),new Set([shared,personal]));
 assert.deepEqual(await heat(a,'group',g),new Set([world,shared]));assert.deepEqual(await heat(b,'group',g),new Set([world,shared]));
 assert.deepEqual(await heat(a,'group',h),new Set([world,different]));assert.deepEqual(await heat(b,'all'),new Set([world]));
 await assert.rejects(heat(x,'group',g),{status:403});
 await act(b,{type:'map.privacy',hidden:true});assert.deepEqual(await heat(b,'group',g),new Set([world]));assert.deepEqual(await heat(b,'mine'),new Set([shared,personal]));
});
test('start pin, location and group audience persist; strangers cannot see or join through links, public starts remain joinable',async t=>{
 const {db,act,g,h,a,b,x}=await setup(t),day=addDays(todayInMoscow(),1),geo={lat:55.73,lon:37.60};
 const make=async(group,audience)=>{const k=id();await act(a,{type:'event.create',id:k,groupId:group,audience,date:day,time:'09:00',title:'От парка',location:'Парк Горького',geo,distanceM:5000});return k};
 const priv=await make(g,'group'),pub=await make(h,'all'),both=(await snapshot(db,b)).state.events,closed=both.find(e=>e.id===priv);
 assert.deepEqual(closed.geo,geo);assert.equal(closed.location,'Парк Горького');assert.equal(closed.audience,'group');assert.ok(!closed.participantIds.includes(b));
 assert.ok(!(await snapshot(db,x)).state.events.some(e=>e.id===priv));await assert.rejects(act(x,{type:'event.join',id:priv,join:true}),{status:403});
 await registrationInvite(db,x,{kind:'event',code:closed.code});assert.equal((await db.query('SELECT 1 FROM event_members WHERE event_id=$1 AND user_id=$2',[priv,x])).rows.length,0);
 await act(b,{type:'event.join',id:priv,join:true});assert.ok((await snapshot(db,x)).state.events.some(e=>e.id===pub));await act(x,{type:'event.join',id:pub,join:true});
 await assert.rejects(make('','group'),{status:400});assert.equal((await db.query('SELECT 1 FROM memberships WHERE group_id=$1 AND user_id=$2',[h,x])).rows.length,0);
});
test('regional address lookup accepts Russian terms and exact house numbers and returns actual coordinates',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'v42-address-')),file=join(dir,'places.sqlite'),db=new DatabaseSync(file);
 db.exec("CREATE TABLE places(label,area,lat,lon,kind); CREATE VIRTUAL TABLE idx USING fts5(terms); INSERT INTO places VALUES ('Тестовая улица, 9','Москва',5573000,3760000,1),('Тестовая улица, 90','Москва',5570000,3750000,1); INSERT INTO idx VALUES ('тестовая улица 9 москва'),('тестовая улица 90 москва');");db.close();
 const find=placeSearch(file);t.after(()=>{find.close();return rm(dir,{recursive:true,force:true})});
 const s=q=>find(new URLSearchParams({q}));
 assert.deepEqual(s('г. Москва, Тестовая, д. 9'),[{label:'Тестовая улица, 9, Москва',point:{lat:55.73,lon:37.6}}]);assert.deepEqual(s('unknown 65'),[]);
 assert.equal(s('55.730, 37.600')[0].point.lat,55.73);assert.throws(()=>s('88, 444'));
});
