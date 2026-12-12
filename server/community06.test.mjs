import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,randomBytes,createHash} from 'node:crypto';
import {openDatabase} from './database.mjs';
import {applyChange,snapshot,routeFor,groupRoutes} from './workspace.mjs';
import {makeConnections} from './connections.mjs';
import {decodeLine,storePrivate,privateRoute,privateRuns} from './private-routes.mjs';
import {todayInMoscow,addDays} from '../src/domain/analytics.ts';
const uuid=randomUUID;
async function person(db){const v=uuid();await db.query('INSERT INTO accounts(id,login,login_key,email,email_key,password_hash,name) VALUES($1,$1,$1,$1,$1,$1,$1)',[v]);return v;}
async function rig(t){const db=await openDatabase();t.after(()=>db.close());return {db,act:(who,c)=>applyChange(db,who,uuid(),c),list:async who=>(await snapshot(db,who)).state}}
test('all runners discover events and groups without leaking journals, join by id, tie a workout to a start, see results and publish exactly once',async t=>{
 const {db,act,list}=await rig(t),a=await person(db),b=await person(db),other=await person(db),g=uuid(),id=uuid(),today=todayInMoscow(),next=addDays(today,1);
 await act(a,{type:'group.create',id:g,name:'Бег',description:'Парк'});assert.equal((await list(b)).catalog[0].members,1);assert.equal((await list(b)).groups.length,0);
 await act(a,{type:'event.create',id,title:'Общий старт',groupId:g,date:next,time:'09:30',geo:{lat:55.75,lon:37.6},location:'Фонтан',distanceM:5200});
 let e=(await list(b)).events[0];assert.deepEqual(e.geo,{lat:55.75,lon:37.6});assert.ok(e.code.length>=32);assert.equal(e.roster[0].id,a);
 for(let i=0;i<2;i++)await act(b,{type:'event.join',id,join:true});assert.equal((await list(other)).events[0].participantIds.length,2);assert.equal((await list(b)).groups.length,0);
 await assert.rejects(act(b,{type:'event.finish',id}),e=>e.status===403);await assert.rejects(act(a,{type:'event.finish',id}),e=>e.status===409);
 await db.query("UPDATE run_events SET day=$2,start_clock='00:00' WHERE id=$1",[id,today]);
 const tr={type:'training.save',id:uuid(),date:today,distanceM:5200,durationSec:1580,note:'Личное',eventId:id};
 await assert.rejects(act(other,tr));await act(b,tr);
 e=(await list(a)).events[0];assert.equal(e.roster.find(x=>x.id===b).distance,5200);assert.equal((await list(a)).trainings.length,0);assert.equal((await list(b)).trainings[0].eventId,id);
 await act(a,{type:'event.finish',id});await act(a,{type:'event.publish',id});await act(a,{type:'event.publish',id});assert.equal((await list(a)).messages.filter(m=>m.body.includes('Итоги')).length,1);
 await assert.rejects(act(other,{type:'event.join',id,join:true}));await act(b,{type:'group.join.open',id:g});await act(b,{type:'group.join.open',id:g});assert.equal((await list(b)).groups.length,1);
});
test('open personal entry and cross-group confirmation scope scores, overlapping teams never score a runner twice',async t=>{
 const {db,act,list}=await rig(t),a=await person(db),b=await person(db),c=await person(db),d=await person(db),g=uuid(),g2=uuid(),id=uuid(),today=todayInMoscow();
 await act(a,{type:'group.create',id:g,name:'Первая',description:''});await act(b,{type:'group.create',id:g2,name:'Вторая',description:''});await act(a,{type:'group.join.open',id:g2});await act(d,{type:'group.join.open',id:g2});
 await act(a,{type:'competition.create',id,scope:'inter',groupId:g,invitedGroups:[g2],metric:'distance',title:'Эстафета',aggregation:'sum',start:today,end:addDays(today,2),target:9000});
 let con=(await list(c)).competitions[0];assert.equal(con.scope,'inter');assert.equal(con.teams.filter(x=>x.accepted).length,1);await assert.rejects(act(d,{type:'competition.team',id,groupId:g2}),e=>e.status===403);
 await act(b,{type:'competition.team',id,groupId:g2});await act(c,{type:'competition.join',id});await act(c,{type:'competition.join',id});
 for(const [i,who] of [a,b,c,d].entries())await act(who,{type:'training.save',id:uuid(),date:today,distanceM:(i+1)*1000,durationSec:500,note:''});
 con=(await list(c)).competitions[0];assert.equal(con.enrolled,true);assert.equal(con.standings.reduce((s,r)=>s+r.value,0),10000);assert.equal(con.standings.find(r=>r.id===g2).value,6000);assert.equal(con.standings.flatMap(r=>r.memberIds).length,4);
});
test('private Strava geometry is purged on disconnect and is separate from group-visible routes',async t=>{
 const {db,act,list}=await rig(t),a=await person(db),b=await person(db),c=await person(db),g=uuid();
 const route=decodeLine('_p~iF~ps|U_ulLnnqC_mqNvxq`@');assert.deepEqual(route[0][0],[38.5,-120.2]);assert.equal(decodeLine('~'),undefined);
 await db.query("INSERT INTO sync_links(owner_id,provider,credentials) VALUES($1,'strava','fixture')",[a]);
 await storePrivate(db,a,[{sourceId:'7123',route,start:1700000100,distanceM:5000,durationSec:1500}]);assert.equal((await privateRuns(db,a))[0].hasRoute,true);assert.deepEqual((await privateRoute(db,a,'7123')).route,route);await assert.rejects(privateRoute(db,b,'7123'));assert.equal((await list(a)).trainings.length,0);
 await act(a,{type:'group.create',id:g,name:'Команда',description:''});await act(b,{type:'group.join.open',id:g});assert.deepEqual(await groupRoutes(db,b,g),[]);
 await act(a,{type:'training.import',accountId:a,runs:[{vendor:'coros',start:1700000100,distanceM:5000,durationSec:1500,route}]});const tr=(await list(a)).trainings[0];assert.equal((await groupRoutes(db,b,g)).length,1);await act(a,{type:'training.save',...tr,mapAudience:'private'});assert.deepEqual(await groupRoutes(db,b,g),[]);await assert.rejects(groupRoutes(db,c,g));await assert.rejects(routeFor(db,b,tr.id));
 await db.query("DELETE FROM sync_links WHERE owner_id=$1 AND provider='strava'",[a]);assert.equal((await privateRuns(db,a)).length,0);
});
test('registered COROS client uses single-use PKCE S256 with browser and session binding, no client secret and explicit auto sync',async t=>{
 const {db}=await rig(t),a=await person(db),sid=uuid();await db.query("INSERT INTO sessions(token_hash,owner_id,expires_at) VALUES($1,$2,now()+interval '1 hour')",[sid,a]);let form;
 const sync=makeConnections(db,new URL('https://vergin42.ru/'),{VIRGIN42_SYNC_KEY:randomBytes(32).toString('hex'),VIRGIN42_COROS_CLIENT_ID:'registered'},async(url,opts)=>{assert.equal(url,'https://mcpeu.coros.com/oauth2/token');form=opts.body;return Response.json({access_token:'synthetic',refresh_token:'synthetic',expires_in:600})});
 const st=await sync.start(a,'coros',sid),u=new URL(st.url);assert.equal(u.pathname,'/oauth2/authorize');assert.equal(u.searchParams.get('code_challenge_method'),'S256');assert.equal(u.searchParams.get('redirect_uri'),'https://vergin42.ru/api/sync/coros/callback');u.searchParams.set('code','fixture');
 await assert.rejects(sync.callback('coros',u,'z'.repeat(43)));await sync.callback('coros',u,st.browser);assert.equal(createHash('sha256').update(form.get('code_verifier')).digest('base64url'),u.searchParams.get('code_challenge'));assert.equal(form.has('client_secret'),false);assert.equal(form.get('resource'),'https://mcpeu.coros.com/mcp');assert.equal((await sync.status(a)).coros.automatic,false);await sync.automatic(a,'coros',true);assert.equal((await sync.status(a)).coros.automatic,true);await assert.rejects(sync.callback('coros',u,st.browser));
});
