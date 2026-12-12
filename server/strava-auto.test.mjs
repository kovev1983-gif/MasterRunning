import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,randomBytes} from 'node:crypto';
import {openDatabase} from './database.mjs';
import {makeConnections} from './connections.mjs';
import {privateRuns} from './private-routes.mjs';
import {activityMap} from './activity-map.mjs';
import {todayInMoscow} from '../src/domain/analytics.ts';
import {makeServer} from './http.mjs';
import {stravaReachability} from './strava-webhook.mjs';

const response=(v,status=200,headers={})=>new Response(JSON.stringify(v),{status,headers:{'content-type':'application/json',...headers}});
test('only an explicit country block marks a server region unavailable',async()=>{
 for(const [status,text,blocked] of [[401,'Authorization Error',false],[403,'Forbidden',false],[403,'CloudFront distribution is configured to block access from your country.',true]]){
   let n=0;const reach=stravaReachability(async()=>{n++;return new Response(text,{status})});await reach.check();await reach.check();assert.equal(n,1);assert.equal(reach.blocked(),blocked);
 }
});
const workout=(id=123)=>({id,sport_type:'TrailRun',start_date:new Date(Date.now()-900000).toISOString(),distance:4210,moving_time:1800,map:{summary_polyline:'_p~iF~ps|U_ulLnnqC_mqNvxq`@'}});
async function fixture(t){
 const db=await openDatabase();t.after(()=>db.close());
 const env={VIRGIN42_SYNC_KEY:randomBytes(32).toString('hex'),VIRGIN42_STRAVA_CLIENT_ID:'42',VIRGIN42_STRAVA_CLIENT_SECRET:'local-fixture'};
 const data={activities:[workout()],athlete:37,sub:null,reads:0,creations:0,fail:0,pages:[],tokenFail:false};
 const fake=async(raw,o={})=>{const u=new URL(raw);
   if(u.pathname.endsWith('/push_subscriptions')){
     if(o.method==='POST'){data.creations++;data.sub={id:984,callback_url:o.body.get('callback_url')};data.verify=o.body.get('verify_token');return response({id:984})}
     return response(data.sub?[data.sub]:[]);
   }
   if(u.pathname.endsWith('/oauth/token')){
     if(data.tokenFail)return response({errors:[{field:'refresh_token',code:'invalid'}]},400);
     return response({athlete:{id:data.athlete},access_token:'local-access',refresh_token:'local-refresh',expires_in:data.expiry??3600});
   }
   assert.equal(u.pathname,'/api/v3/athlete/activities');assert.equal(o.headers.authorization,'Bearer local-access');data.reads++;
   if(data.during){const f=data.during;data.during=null;await f()}
   if(data.fail)return response({},data.fail,{'retry-after':'90'});
   const page=Number(u.searchParams.get('page'));data.pages.push(page);return response(data.activities.slice((page-1)*200,page*200));
 };
 const base=new URL('https://example.invalid/'),sync=makeConnections(db,base,env,fake);
 const owners=[];for(let i=0;i<2;i++){const id=randomUUID();await db.query('INSERT INTO accounts(id,login,login_key,email,email_key,password_hash,name) VALUES($1,$1,$1,$1,$1,$1,$1)',[id]);owners.push(id)}
 const owner=owners[0],sid=randomUUID();await db.query("INSERT INTO sessions(token_hash,owner_id,expires_at) VALUES ($1,$2,now()+interval '1 day')",[sid,owner]);
 async function link(){const s=await sync.start(owner,'strava',sid);const u=new URL(s.url);u.searchParams.set('code','local-oauth');return sync.callback('strava',u,s.browser)}
 async function due(){await db.query("UPDATE sync_links SET last_pull=NULL,next_sync=now() WHERE owner_id=$1",[owner])}
 const event=(aspect,more={})=>({owner_id:37,object_id:123,object_type:'activity',aspect_type:aspect,subscription_id:984,event_time:Math.floor(Date.now()/1000),updates:{},...more});
 return {db,data,env,base,sync,fake,owner,other:owners[1],link,due,event};
}
test('Strava webhook validates the official challenge, acknowledges events without API calls and never duplicates a run',async t=>{
 const {sync,data,db,env,fake,owner,other,link,due,event}=await fixture(t);
 const app=makeServer({db,dist:'.',publicUrl:'http://127.0.0.1/',syncEnv:env,syncFetch:fake,jwtSecret:'local-only-fixture-for-strava-webhook'});
 await new Promise(r=>app.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>app.close(r)));
 const local=new URL('http://127.0.0.1:'+app.address().port);
 const {stravaHooks}=await import('./strava-webhook.mjs');
 const manager=stravaHooks(db,new URL('http://127.0.0.1/'),Buffer.from(env.VIRGIN42_SYNC_KEY,'hex'),{id:'42',secret:env.VIRGIN42_STRAVA_CLIENT_SECRET},fake);
 await manager.ensure();await manager.ensure();assert.equal(data.creations,1);
 const hook=new URL(new URL(data.sub.callback_url).pathname,local);
 hook.search=new URLSearchParams({'hub.mode':'subscribe','hub.challenge':'hello','hub.verify_token':'wrong'});
 assert.equal((await fetch(hook)).status,403);hook.searchParams.set('hub.verify_token',data.verify);assert.deepEqual(await(await fetch(hook)).json(),{'hub.challenge':'hello'});hook.search='';
 const post=async(e)=>fetch(hook,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(e)});
 await link();assert.equal((await sync.status(owner)).strava.automatic,true);assert.equal((await sync.status(other)).strava.connected,false);
 assert.equal((await post(event('create',{subscription_id:1}))).status,403);
 const first=event('create');assert.equal((await post(first)).status,200);assert.equal((await post(first)).status,200);assert.equal(data.reads,0);
 await sync.tick();assert.equal(data.reads,1);assert.equal((await privateRuns(db,owner)).length,1);assert.deepEqual(await privateRuns(db,other),[]);
 const q=new URLSearchParams({period:'week',date:todayInMoscow(new Date(data.activities[0].start_date)),scope:'group'});
 const map=await activityMap(db,owner,q);assert.equal(map.rows[0].key,'s-123');assert.equal(map.rows[0].heatAllowed,false);assert.ok(map.rows[0].route);
 assert.equal((await activityMap(db,other,q)).rows.length,0);assert.equal((await db.query('SELECT 1 FROM trainings')).rows.length,0);
 assert.equal((await post(first)).status,200);await sync.tick();assert.equal(data.reads,1);
 data.activities[0].distance=5400;await post(event('update',{updates:{title:'Changed'}}));await due();await sync.tick();
 assert.equal((await privateRuns(db,owner))[0].distanceM,5400);assert.equal((await privateRuns(db,owner)).length,1);
 await sync.automatic(owner,'strava',false);await post(event('delete'));assert.deepEqual(await privateRuns(db,owner),[]);
 await post(event('create',{object_id:124}));const n=data.reads;await sync.tick();assert.equal(data.reads,n);
 await post(event('update',{object_type:'athlete',object_id:37,updates:{authorized:'false'}}));assert.equal((await sync.status(owner)).strava.connected,false);
});
test('all pages are read atomically, limits are shared, missed pushes reconcile and matching a journal entry counts only once',async t=>{
 const {db,data,sync,owner,link,due}=await fixture(t);await link();
 data.activities=Array.from({length:200},(_,i)=>({...workout(i+1),sport_type:'Ride'})).concat(workout(201),workout(202),workout(202));
 await sync.tick();assert.deepEqual(data.pages,[1,2]);assert.equal((await privateRuns(db,owner)).length,2);
 const row=(await privateRuns(db,owner))[0];
 await db.query("INSERT INTO trainings(id,owner_id,day,distance_m,import_vendor,import_start,import_distance_m) VALUES($1,$2,current_date,$3,'coros',$4,$3)",[randomUUID(),owner,row.distanceM,row.start]);
 assert.ok((await privateRuns(db,owner)).find(x=>x.id===row.id).matched);
 await due();data.fail=429;await sync.tick();assert.match((await sync.status(owner)).strava.error,/частоту/);const n=data.reads;
 await due();await sync.tick();assert.equal(data.reads,n);assert.equal((await privateRuns(db,owner)).length,2);
 await db.query("UPDATE strava_push_apps SET read_after=now()-interval '1 second'");data.fail=0;data.activities=[];await sync.tick();assert.equal((await privateRuns(db,owner)).length,0);
 await sync.disconnect(owner,'strava');assert.equal((await sync.status(owner)).strava.connected,false);
});
test('an in-flight refresh cannot restore removed activities, and a different app callback is never replaced',async t=>{
 const {db,sync,data,owner,link,event,due}=await fixture(t);
 data.sub={id:5,callback_url:'https://example.invalid/some-other-integration'};await sync.hooks.ensure();assert.equal(data.creations,0);assert.equal((await sync.status(owner)).strava.webhook,false);
 data.sub=null;await db.query("UPDATE strava_push_apps SET check_after=now()");await sync.hooks.ensure();
 const path=new URL(data.sub.callback_url).pathname.split('/').pop();await link();await sync.tick();await due();
 data.during=()=>sync.hooks.receive(path,event('delete'));
 await assert.rejects(sync.pull(owner,'strava'),/изменилось/);assert.equal((await privateRuns(db,owner)).length,0);
 await due();await sync.hooks.receive(path,event('update',{owner_id:99,object_id:99,object_type:'athlete',updates:{authorized:'false'}}));assert.equal((await sync.status(owner)).strava.connected,true);
 data.fail=401;await sync.tick();assert.equal((await sync.status(owner)).strava.connected,false);
});
test('two Virgin42 users authorize their own Strava accounts and revoking one leaves the other intact',async t=>{
 const {db,data,sync,owner,other,link,event}=await fixture(t);await sync.hooks.ensure();await link();await sync.tick();
 const sid=randomUUID();await db.query("INSERT INTO sessions(token_hash,owner_id,expires_at) VALUES($1,$2,now()+interval '1 day')",[sid,other]);
 data.athlete=810;data.activities=[{...workout(888),distance:12000}];
 const s=await sync.start(other,'strava',sid),u=new URL(s.url);u.searchParams.set('code','local-second-athlete');
 await sync.callback('strava',u,s.browser);await sync.tick();
 assert.deepEqual((await privateRuns(db,owner)).map(r=>r.id),['123']);assert.deepEqual((await privateRuns(db,other)).map(r=>r.id),['888']);
 const path=new URL(data.sub.callback_url).pathname.split('/').pop();
 await sync.hooks.receive(path,event('update',{object_type:'athlete',object_id:37,updates:{authorized:false}}));
 assert.equal((await sync.status(owner)).strava.connected,false);assert.equal((await sync.status(other)).strava.connected,true);
 assert.deepEqual((await privateRuns(db,other)).map(r=>r.id),['888']);
});
