import test from 'node:test';
import assert from 'node:assert/strict';import {randomUUID as id} from 'node:crypto';
import {openDatabase} from './database.mjs';import {snapshot,applyChange} from './workspace.mjs';
import {activityMap} from './activity-map.mjs';import {todayInMoscow,addDays,bounds} from '../src/domain/analytics.ts';
import {shiftMapPeriod,locationOf} from '../src/domain/activity-map.ts';
const day=todayInMoscow(),track=[[[55.751,37.611],[55.754,37.623]],[[55.755,37.624],[55.758,37.629]]];
async function setup(t){const db=await openDatabase();t.after(()=>db.close());async function runner(name){const u=id();await db.query('INSERT INTO accounts(id,login,login_key,email,email_key,password_hash,name) VALUES($1,$1,$1,$1,$1,$1,$2)',[u,name]);return u}const a=await runner('Анна'),b=await runner('Иван'),c=await runner('Ольга'),x=await runner('Антон'),g=id(),h=id();const act=(u,data)=>applyChange(db,u,id(),data),snap=async u=>(await snapshot(db,u)).state;await act(a,{type:'group.create',id:g,name:'Орбита',description:''});await act(a,{type:'group.create',id:h,name:'Другой клуб',description:''});for(const u of[b,c])await act(u,{type:'group.join.open',id:g});return {db,a,b,c,x,g,h,act,snap}}
test('company directory flows from owner and administrator through per-group participant choice into a frozen department scoreboard',async t=>{
 const {db,a,b,c,x,g,h,act,snap}=await setup(t);const add=(u,gid,company,division)=>act(u,{type:'directory.save',id:id(),groupId:gid,company,division,submit:false});
 await act(a,{type:'group.admin',groupId:g,userId:b,enabled:true});await add(a,g,'Орбита','Разработка');await add(b,g,' орбита ','Сервис');await add(a,g,'Спутник','Сервис');await add(a,h,'Орбита','Сервис');
 await assert.rejects(add(c,g,'Чужое','Клуб'),{status:403});await assert.rejects(add(a,g,'Орбита','сервис'));
 const dirs=(await snap(a)).directory,dev=dirs.find(d=>d.division==='Разработка'),svc=dirs.find(d=>d.groupId===g&&d.companyId===dev.companyId&&d.division==='Сервис'),other=dirs.find(d=>d.company==='Спутник'),away=dirs.find(d=>d.groupId===h);assert.notEqual(away.companyId,dev.companyId);assert.equal(svc.company,dev.company);
 const choose=(u,gid,co,div)=>act(u,{type:'group.organization',groupId:gid,companyId:co,divisionId:div});
 await assert.rejects(choose(c,g,dev.companyId,other.id),{status:400});await assert.rejects(choose(c,g,away.companyId,away.id),{status:400});await assert.rejects(choose(x,g,dev.companyId,dev.id),{status:403});
 await choose(a,g,dev.companyId,dev.id);await choose(b,g,svc.companyId,svc.id);await choose(c,g,other.companyId,other.id);await choose(a,h,away.companyId,away.id);
 assert.equal((await snap(a)).myOrganizations.length,2);
 const cid=id(),cmd={type:'competition.create',id:cid,groupId:g,title:'Кубок Орбиты',metric:'distance',aggregation:'sum',scope:'intra',start:day,end:addDays(day,2),directoryCompanyId:dev.companyId};
 await act(b,cmd);await assert.rejects(act(a,{...cmd,id:id(),directoryCompanyId:other.companyId}),{status:400});
 const run=(u,n)=>act(u,{type:'training.save',id:id(),note:'',date:day,distanceM:n,durationSec:1800});
 await run(a,5000);await run(b,7000);await run(c,14000);let contest=(await snap(a)).competitions.find(t=>t.id===cid);assert.equal(contest.directoryCompanyName,'Орбита');assert.deepEqual(contest.standings.map(r=>[r.id,r.value]),[[svc.id,7000],[dev.id,5000]]);
 await assert.rejects(act(c,{type:'competition.join',id:cid}),{status:403});assert.ok(!(await snap(x)).competitions.some(t=>t.id===cid));await assert.rejects(act(x,{type:'competition.invite',code:contest.inviteCode}),{status:403});
 await choose(b,g,dev.companyId,dev.id);await choose(c,g,dev.companyId,null);await assert.rejects(act(c,{type:'competition.join',id:cid}),{status:403});contest=(await snap(b)).competitions.find(t=>t.id===cid);assert.deepEqual(contest.standings.map(r=>r.value),[7000,5000]);assert.equal((await snap(a)).myOrganizations.find(o=>o.groupId===h).divisionId,away.id);
 await act(a,{type:'directory.archive',id:svc.id,version:svc.version,archived:true});await assert.rejects(choose(c,g,dev.companyId,svc.id),{status:400});
 assert.equal((await snap(a)).competitions.find(t=>t.id===cid).standings[0].name,'Сервис');
});
test('map period filters show own and explicitly shared colleagues, preserve tracks, markers, avatars and Strava privacy',async t=>{
 const {db,a,b,c,x,g,h,act}=await setup(t),anchor='2026-12-06',make=async(u,when,km,route,point,share=false,vendor=null)=>{const k=id();await db.query('INSERT INTO trainings(id,owner_id,day,distance_m,duration_sec,note,route,start_point,share_route,import_vendor,import_start,import_distance_m) VALUES($1,$2,$3,$4,1800,\'\',$5::jsonb,$6::jsonb,$7,$8,CASE WHEN $8::text IS NULL THEN NULL ELSE 1796521000 END,CASE WHEN $8::text IS NULL THEN NULL ELSE $4::integer END)',[k,u,when,km,route?JSON.stringify(route):null,point?JSON.stringify(point):null,share,vendor]);return k};
 const mine=await make(a,anchor,5000,track,null),noGps=await make(a,anchor,1800,null,null),peer=await make(b,anchor,7000,track,null,true),onlyPoint=await make(b,anchor,3500,null,{lat:55.7,lon:37.6},true),secret=await make(b,anchor,1100,track,null,false);
 await make(x,anchor,6000,track,null,true);await make(b,anchor,11000,track,null,true,'strava');await make(a,'2026-12-19',1200,null,null);await make(a,'2026-01-02',1500,null,null);await make(a,'2025-12-06',8000,null,null);
 await db.query("UPDATE accounts SET avatar=decode('aabb','hex') WHERE id=$1",[a]);
 await db.query("INSERT INTO sync_links(owner_id,provider,credentials) VALUES($1,'strava','fixture'),($2,'strava','fixture')",[a,b]);
 await db.query("INSERT INTO private_service_runs(owner_id,provider,source_id,started,distance_m,duration_sec,route) VALUES($1,'strava','3003',1796547600,4200,1000,$2::jsonb),($3,'strava','3004',1796547600,4900,1200,$2::jsonb)",[a,JSON.stringify(track),b]);
 const req=(u,scope,period='week',extra={})=>activityMap(db,u,new URLSearchParams({scope,period,date:anchor,...extra}));const own=await req(a,'mine');
 assert.equal(own.rows.length,3);assert.ok(own.rows.every(r=>r.mine));assert.deepEqual(own.rows.find(r=>r.key==='t-'+mine).route,track);assert.equal(locationOf(own.rows.find(r=>r.key==='t-'+noGps)),undefined);assert.ok(own.rows.find(r=>r.key==='t-'+mine).photo.includes(a));assert.ok(own.rows.some(r=>r.key==='s-3003'));
 await act(b,{type:'group.join.open',id:h});const shared=await req(a,'group');assert.equal(shared.rows.length,5);assert.ok(!shared.rows.some(r=>r.key==='t-'+secret||r.key==='s-3004'));assert.equal(shared.rows.filter(r=>r.key==='t-'+peer).length,1);assert.deepEqual(locationOf(shared.rows.find(r=>r.key==='t-'+onlyPoint)),[55.7,37.6]);
 assert.equal((await req(a,'mine','month')).rows.length,4);assert.equal((await req(a,'mine','year')).rows.length,5);
 await assert.rejects(req(x,'group','month',{club:g}),{status:403});await assert.rejects(req(a,'mine','all'),{status:400});await assert.rejects(req(a,'mine','week',{after:'bad'}),{status:400});
 await db.query('UPDATE trainings SET share_route=false WHERE id=$1',[peer]);assert.ok(!(await req(a,'group')).rows.some(r=>r.key==='t-'+peer));
 await db.query('UPDATE private_service_runs SET training_id=$1 WHERE owner_id=$2 AND source_id=$3',[noGps,a,'3003']);const linked=await req(a,'mine');assert.ok(!linked.rows.some(r=>r.key==='s-3003'));assert.deepEqual(linked.rows.find(r=>r.key==='t-'+noGps).route,track);
});
test('map pagination returns the entire selected calendar interval without overlaps, including leap days and year boundaries',async t=>{
 const {db,a}=await setup(t);await db.query("INSERT INTO trainings(id,owner_id,day,distance_m,note) SELECT 'activity-paged-'||i,$1,'2028-02-29'::date,1000,'' FROM generate_series(1,108)i",[a]);
 const q=new URLSearchParams({period:'month',scope:'mine',date:'2028-02-28'});const keys=[];let count=0;while(true){const r=await activityMap(db,a,q);keys.push(...r.rows.map(x=>x.key));count++;if(!r.next)break;q.set('after',r.next)}assert.equal(count,3);assert.equal(new Set(keys).size,108);assert.equal(keys.length,108);
 assert.equal(shiftMapPeriod('month','2028-03-31',-1),'2028-02-01');assert.equal(shiftMapPeriod('year','2028-02-29',-1),'2027-01-01');assert.equal(bounds('week','2026-01-01').start,'2025-12-29');
});
