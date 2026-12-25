import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { openDatabase } from './database.mjs';
import { register } from './auth.mjs';
import { accessTokens } from './access.mjs';
import { digest } from './validation.mjs';
import { makeServer } from './http.mjs';
import { normalizeAppleExport } from './apple-watch.mjs';

const start = '2025-08-08T08:30:00+03:00';
const end = '2025-08-08T09:03:00+03:00';
const workout = { id: '550e8400-e29b-41d4-a716-446655440000', name:'Running', start, end,
  duration: 1900, distance:{qty:3.5,units:'mi'}, route:[{latitude:55.72,longitude:37.61},{latitude:55.73,longitude:37.62}],
  heartRate: {qty:150,units:'bpm'} };

test('maps workout-only exports with actual units and private GPS; ignores non-running activities', () => {
  const sample = normalizeAppleExport({data:{workouts:[workout,{...workout,name:'Cycling'}],metrics:[{name:'sleep',data:[{value:9}]}]}});
  assert.equal(sample.invalid,0);
  assert.equal(sample.skipped,1);
  assert.deepEqual(sample.runs,[{vendor:'apple-health',healthId:workout.id.toUpperCase(),start:Date.parse(start)/1000,
    durationSec:1900,distanceM:5633,route:[[[55.72,37.61],[55.73,37.62]]]}]);
  const healthKit = normalizeAppleExport({metrics:[{name:'workouts',samples:[{activityType:{name:'Running',rawValue:37},
    startDate:start,endDate:end,durationSeconds:1900,distanceMeters:5633,workoutUUID:workout.id,route:{points:[{lat:55.72,lon:37.61},{lat:55.73,lon:37.62}]} }]}]});
  assert.deepEqual(healthKit.runs,sample.runs);
  assert.equal(normalizeAppleExport({type:'test'}).test,true);
  assert.equal(normalizeAppleExport({workouts:[]}).runs.length,0);
  assert.equal(normalizeAppleExport({workouts:[{...workout,distance:{qty:5,units:'unknown'},route:[]}]}).invalid,1);
  const unknown = normalizeAppleExport({unexpected:{privateText:'PERSONAL_VALUE'}});
  assert.equal(unknown.unknown,true);
  assert.doesNotMatch(unknown.shape,/PERSONAL_VALUE/);
});

test('Apple Watch webhook is account bound, revocable, idempotent, and shares only private running metrics', async t => {
  const db=await openDatabase();
  const jwt='test-only-apple-watch-connection-0123456789';
  const app=makeServer({db,publicUrl:'http://127.0.0.1/',dist:'dist',jwtSecret:jwt});
  await new Promise(resolve=>app.listen(0,'127.0.0.1',resolve));
  t.after(async()=>{app.closeAllConnections();await new Promise(resolve=>app.close(resolve));await db.close()});
  const base='http://127.0.0.1:'+app.address().port+'/api/';
  async function user(login) {
    const session=await register(db,{login,email:login+'@example.invalid',name:login,password:'Runner-12345-test'});
    const owner=(await db.query('SELECT id FROM accounts WHERE login=$1',[login])).rows[0].id;
    const access=await accessTokens(jwt).issue(owner,digest(session));
    return {owner,cookie:'virgin42_access='+access};
  }
  const a=await user('watcha'),b=await user('watchb');
  async function call(path,{method='GET',body,cookie,token}={},status=200) {
    const res=await fetch(base+path,{method,headers:{...(body?{'content-type':'application/json'}:{}),...(cookie?{cookie}:{}),...(token?{authorization:'Bearer '+token}:{})},body:body?JSON.stringify(body):undefined});
    assert.equal(res.status,status);
    return res.json();
  }
  assert.equal((await call('apple-watch',{cookie:a.cookie})).linked,false);
  await call('apple-watch',{method:'POST',body:{action:'connect'}},401);
  const linked=await call('apple-watch',{method:'POST',cookie:a.cookie,body:{action:'connect'}});
  assert.equal(linked.linked,true);
  assert.ok(linked.token.startsWith('mr_aw_'));
  const credential=(await db.query("SELECT credentials FROM sync_links WHERE owner_id=$1 AND provider='apple-health-export'",[a.owner])).rows[0].credentials;
  assert.equal(credential,digest(linked.token));
  assert.equal((await call('apple-watch',{cookie:b.cookie})).linked,false);
  assert.equal((await call('apple-watch',{cookie:a.cookie})).token,undefined);
  const post=(body,token=linked.token,status=200)=>call('apple-watch/import',{method:'POST',token,body},status);
  await post({type:'test'},'bad',401);
  await post({type:'test'});
  assert.ok((await call('apple-watch',{cookie:a.cookie})).receivedAt);
  assert.equal((await call('apple-watch',{cookie:a.cookie})).syncedAt,null);
  const body={data:{workouts:[{...workout,id:randomUUID(),mapAudience:'all',accountId:b.owner},{...workout,name:'Cycling',id:randomUUID()}],metrics:[{name:'heartRate',data:[{privateReading:123}]}]}};
  const first=await post(body), repeat=await post(body);
  assert.equal(first.inserted,1);assert.equal(first.skipped,1);assert.equal(repeat.duplicates,1);
  const rows=(await db.query('SELECT owner_id,import_vendor,distance_m,duration_sec,share_route,public_route,route FROM trainings')).rows;
  assert.deepEqual(rows,[{owner_id:a.owner,import_vendor:'apple-health',distance_m:5633,duration_sec:1900,share_route:false,public_route:false,route:[[[55.72,37.61],[55.73,37.62]]]}]);
  const complete=await call('apple-watch',{cookie:a.cookie});assert.ok(complete.syncedAt);assert.equal(complete.error,null);
  await post({unexpected:'PRIVATE_HEALTH_DATA'},linked.token,422);
  const err=(await db.query("SELECT last_error FROM sync_links WHERE owner_id=$1 AND provider='apple-health-export'",[a.owner])).rows[0].last_error;
  assert.doesNotMatch(err,/PRIVATE_HEALTH_DATA/);
  const renewed=await call('apple-watch',{method:'POST',cookie:a.cookie,body:{action:'connect'}});
  assert.notEqual(renewed.token,linked.token);
  await post(body,linked.token,401);
  await post(body,renewed.token);
  await call('apple-watch',{method:'POST',cookie:a.cookie,body:{action:'disconnect'}});
  await post(body,renewed.token,401);
  assert.equal(Number((await db.query('SELECT count(*) FROM trainings')).rows[0].count),1);
});
