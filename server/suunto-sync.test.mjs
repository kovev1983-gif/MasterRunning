import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,randomUUID,createHmac} from 'node:crypto';
import {Encoder,Profile} from '@garmin/fitsdk';
import {openDatabase} from './database.mjs';
import {makeConnections} from './connections.mjs';
import {applyChange} from './workspace.mjs';
import {activityMap} from './activity-map.mjs';
import {fitRuns} from '../src/domain/fit.ts';

const response=(body,status=200,headers={})=>new Response(JSON.stringify(body),{status,headers});
const hour=3600000, start=Math.floor((Date.now()-hour*2)/1000)*1000;
const run=(id='run-1',ms=start)=>({workoutKey:id,activityId:22,startTime:ms,totalDistance:6012,totalTime:1800});
function fit(ms) {
  const enc=new Encoder(),begin=new Date(ms),end=new Date(ms+1800000);
  enc.onMesg(Profile.MesgNum.FILE_ID,{type:'activity',manufacturer:'suunto',timeCreated:begin});
  for(const [i,t] of [begin,end].entries()) enc.onMesg(Profile.MesgNum.RECORD,{timestamp:t,
    positionLat:Math.round((55.71+i/100)*2**31/180),positionLong:Math.round(37.62*2**31/180)});
  enc.onMesg(Profile.MesgNum.SESSION,{sport:'running',startTime:begin,timestamp:end,totalDistance:6012,totalTimerTime:1800});
  return new Uint8Array(enc.close());
}

test('a Suunto FIT larger than 2 MB keeps GPS endpoints when read on Android, web and server',()=>{
  const source=fit(start),header=source[0],tail=source.length-2;
  const paddingSize=251, repetitions=8500;
  const padded=new Uint8Array(tail+9+paddingSize*repetitions+2);
  padded.set(source.subarray(0,tail));padded.set([0x4f,0,0,0xfe,0,1,1,250,2],tail);
  for(let i=0;i<repetitions;i++) padded[tail+9+i*paddingSize]=15;
  const view=new DataView(padded.buffer);
  view.setUint32(4,padded.length-header-2,true);
  if(header===14)view.setUint16(12,0,true);
  let crc=0;
  for(const byte of padded.subarray(0,-2)){
    crc^=byte;
    for(let i=0;i<8;i++)crc=(crc>>>1)^(crc&1?0xa001:0);
  }
  view.setUint16(padded.length-2,crc,true);
  assert.deepEqual(fitRuns(padded.buffer)[0].route,fitRuns(source.buffer)[0].route);
});

async function setup(t) {
  const db=await openDatabase();
  t.after(()=>db.close());
  const key=randomBytes(32).toString('hex'),secret='local-webhook-fixture';
  const env={VIRGIN42_SYNC_KEY:key,VIRGIN42_SUUNTO_CLIENT_ID:'test-client',VIRGIN42_SUUNTO_CLIENT_SECRET:'fixture',
    VIRGIN42_SUUNTO_SUBSCRIPTION_KEY:'local-subscription',VIRGIN42_SUUNTO_WEBHOOK_SECRET:secret};
  const state={rows:[run()],fitStatus:200,fitReads:0,pages:[],detail:new Map(),access:'',refreshes:0};
  const fetcher=async (target,options={})=>{
    const url=new URL(target);
    if(url.pathname==='/oauth/token') {
      assert.equal(options.headers.authorization,'Basic '+Buffer.from('test-client:fixture').toString('base64'));
      if(options.body.get('grant_type')==='refresh_token'){
        assert.equal(options.body.get('refresh_token'),'fixture-refresh');
        state.refreshes++;
      }
      const claims=Buffer.from(JSON.stringify({user:'suunto-runner'})).toString('base64url');
      state.access='header.'+claims+'.sig'+state.refreshes;
      return response({access_token:state.access,refresh_token:'fixture-refresh',expires_in:state.refreshes?3600:5});
    }
    assert.equal(url.origin,'https://cloudapi.suunto.com');
    assert.equal(options.headers.authorization,'Bearer '+state.access);
    assert.equal(options.headers['Ocp-Apim-Subscription-Key'],'local-subscription');
    if(url.pathname==='/v3/workouts') {
      if(state.beforeRead){const f=state.beforeRead;state.beforeRead=null;await f();}
      if(state.listStatus)return response({},state.listStatus,{'retry-after':'120'});
      const offset=Number(url.searchParams.get('offset'));
      assert.equal(url.searchParams.get('filter-by-modification-time'),'false');
      assert.ok(Number(url.searchParams.get('since'))<start);
      state.pages.push(offset);
      return response({error:null,payload:state.rows.slice(offset,offset+Number(url.searchParams.get('limit')))});
    }
    const match=/^\/v3\/workouts\/([\w-]+)(\/fit)?$/.exec(url.pathname);
    assert.ok(match,'unexpected URL');
    const data=state.rows.find(r=>r.workoutKey===match[1])??state.detail.get(match[1]);
    if(!data)return response({},404);
    if(!match[2])return response({payload:data});
    state.fitReads++;
    return state.fitStatus===200?new Response(fit(data.startTime)):response({},state.fitStatus,{'retry-after':'300'});
  };
  const base=new URL('https://virgin42.test/'),svc=makeConnections(db,base,env,fetcher);
  const owner=randomUUID(),other=randomUUID(),sid=randomUUID();
  for(const id of [owner,other])await db.query('INSERT INTO accounts(id,login,login_key,email,email_key,password_hash,name) VALUES($1,$1,$1,$1,$1,$1,$1)',[id]);
  await db.query("INSERT INTO sessions(token_hash,owner_id,expires_at) VALUES($1,$2,now()+interval '1 day')",[sid,owner]);
  async function link(){
    const next=await svc.start(owner,'suunto',sid);
    const url=new URL(next.url);
    assert.equal(url.origin,'https://cloudapi-oauth.suunto.com');
    assert.equal(url.searchParams.get('redirect_uri'),new URL('api/sync/suunto/callback',base).href);
    url.searchParams.set('code','test-code');
    return svc.callback('suunto',url,next.browser);
  }
  const due=()=>db.query("UPDATE sync_links SET last_pull=NULL,next_sync=now() WHERE owner_id=$1 AND provider='suunto'",[owner]);
  const signed=(event)=>{const bytes=Buffer.from(JSON.stringify(event));return [bytes,createHmac('sha256',secret).update(bytes).digest('hex')];};
  return {db,state,svc,owner,other,due,link,signed,env,fetcher};
}

test('Suunto OAuth imports a personal GPS route, merges a previous FIT and leaves edited/deleted runs intact',async t=>{
  const {db,state,svc,owner,other,due,link}=await setup(t);
  assert.equal(await link(),'connected');
  assert.equal((await svc.status(owner)).suunto.automatic,true);
  assert.equal((await svc.status(other)).suunto.connected,false);
  await applyChange(db,owner,randomUUID(),{type:'training.import',accountId:owner,runs:[
    {vendor:'suunto',start:start/1000,distanceM:6011,durationSec:1800,mapAudience:'private'}]});
  await svc.tick();
  assert.equal(state.refreshes,1);
  assert.equal(state.fitReads,1);
  const [stored]=(await db.query('SELECT id,day::text AS date,share_route,route,version FROM trainings WHERE owner_id=$1',[owner])).rows;
  assert.equal(stored.share_route,false);
  assert.equal(stored.route[0].length,2);
  const date=stored.date;
  assert.equal((await activityMap(db,owner,new URLSearchParams({scope:'mine',period:'year',date}))).rows.length,1);
  assert.equal((await activityMap(db,other,new URLSearchParams({scope:'all',period:'year',date}))).rows.length,0);
  assert.deepEqual((await db.query('SELECT distance_m FROM training_score_revisions WHERE owner_id=$1',[owner])).rows,[{distance_m:6011}]);
  await applyChange(db,owner,randomUUID(),{type:'training.save',id:stored.id,version:stored.version,date,distanceM:6100,durationSec:1800,note:'моя правка'});
  state.rows[0].totalDistance=6140;
  await due();
  const receipt=await svc.pull(owner,'suunto');
  assert.equal(receipt.inserted,0); assert.equal(receipt.duplicates,1); assert.equal(state.fitReads,1);
  await applyChange(db,owner,randomUUID(),{type:'training.delete',id:stored.id,version:stored.version+1});
  await due();await svc.pull(owner,'suunto');
  assert.deepEqual((await db.query('SELECT distance_m,note,deleted_at IS NOT NULL AS deleted FROM trainings')).rows,[{distance_m:6100,note:'моя правка',deleted:true}]);
});

test('Suunto pages past 100 sports, imports more than 50 runs atomically and retries late FIT without doubling kilometres',async t=>{
  const {db,state,svc,owner,due,link}=await setup(t);
  state.rows=Array.from({length:105},(_,i)=>({...run('a'+i,start-i*60000),activityId:i<3?2:1,isPrivate:true}));
  state.fitStatus=404;
  await link();
  const receipt=await svc.pull(owner,'suunto');
  assert.deepEqual(state.pages,[0,100]);assert.equal(receipt.inserted,102);assert.equal(receipt.pending,102);
  assert.equal(state.fitReads,4);assert.equal((await db.query('SELECT count(*)::int AS n FROM trainings WHERE share_route')).rows[0].n,0);
  await db.query("UPDATE trainings SET suunto_fit_after=NULL WHERE suunto_key IS NOT NULL");
  state.fitStatus=200; await due();
  const again=await svc.pull(owner,'suunto');
  assert.equal(again.inserted,0);assert.equal(again.duplicates,102);assert.equal(again.files,4);
  assert.equal((await db.query('SELECT count(*)::int AS n FROM trainings WHERE route IS NOT NULL')).rows[0].n,4);
});

test('a private Suunto GPS track arriving after a shared distance stays private',async t=>{
  const {db,state,svc,owner,other,link}=await setup(t);
  state.rows[0].isPrivate=true;
  await applyChange(db,owner,randomUUID(),{type:'training.import',accountId:owner,runs:[
    {vendor:'suunto',start:start/1000,distanceM:6012,durationSec:1800,mapAudience:'all'}]});
  await link();
  const receipt=await svc.pull(owner,'suunto');
  assert.equal(receipt.inserted,0);
  const [record]=(await db.query('SELECT day::text AS date,share_route,public_route,route IS NOT NULL AS gps FROM trainings WHERE owner_id=$1',[owner])).rows;
  assert.equal(record.gps,true);assert.equal(record.share_route,false);assert.equal(record.public_route,false);
  assert.equal((await activityMap(db,other,new URLSearchParams({scope:'all',period:'year',date:record.date}))).rows.length,0);
});

test('signed Suunto events wake only the linked runner, deduplicate deliveries and respect pause, revocation and disconnect',async t=>{
  const {db,state,svc,owner,other,due,link,signed}=await setup(t);
  await link(); state.rows=[];
  const old=run('old-run',start-40*86400000);
  state.detail.set(old.workoutKey,old);
  const event={type:'WORKOUT_CREATED',username:'suunto-runner',workout:old};
  const [raw,signature]=signed(event);
  await assert.rejects(svc.suuntoNotice(Buffer.concat([raw,Buffer.from(' ')]),signature),e=>e.status===403);
  await svc.suuntoNotice(...signed({...event,username:'someone-else'}));
  assert.equal((await db.query('SELECT owner_id FROM suunto_notices')).rows.length,0);
  await svc.suuntoNotice(raw,signature);await svc.suuntoNotice(raw,signature);
  assert.deepEqual((await db.query('SELECT owner_id FROM suunto_notices')).rows,[{owner_id:owner}]);
  await svc.tick();assert.equal(state.fitReads,1);
  assert.equal((await db.query('SELECT handled FROM suunto_notices')).rows[0].handled,true);
  await svc.automatic(owner,'suunto',false);
  await svc.suuntoNotice(...signed({...event,workout:run('paused')}));
  assert.equal((await db.query('SELECT count(*)::int AS n FROM suunto_notices')).rows[0].n,1);
  await assert.rejects(svc.pull(other,'suunto'),e=>e.status===409);
  await due(); state.beforeRead=()=>svc.disconnect(owner,'suunto');
  await assert.rejects(svc.pull(owner,'suunto'),e=>e.status===409);
  assert.equal((await db.query('SELECT handled FROM suunto_notices')).rows.length,0);
  assert.equal((await svc.status(owner)).suunto.connected,false);
});
