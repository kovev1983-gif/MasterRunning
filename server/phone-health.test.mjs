import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { openDatabase } from './database.mjs';
import { makeServer } from './http.mjs';
import { register } from './auth.mjs';
import { applyChange, importTrainings } from './workspace.mjs';

test('phone workout sync binds sessions, merges COROS in either order and keeps GPS private',async t=>{
  const db=await openDatabase();
  const app=makeServer({db,publicUrl:'http://127.0.0.1/',dist:'dist',
    jwtSecret:'test-only-running-phone-integration-0123456789'});
  await new Promise(resolve=>app.listen(0,'127.0.0.1',resolve));
  t.after(async()=>{app.closeAllConnections();await new Promise(resolve=>app.close(resolve));await db.close()});
  const base='http://127.0.0.1:'+app.address().port+'/api/auth/';
  const session=await register(db,{login:'phonerunner',email:'phone@example.invalid',name:'Аня',password:'Runner-123-test'});
  const owner=(await db.query('SELECT id FROM accounts')).rows[0].id;
  const post=async(data,status=200,token=session,path='health-runs')=>{
    const response=await fetch(base+path,{method:'POST',body:JSON.stringify(data),
      headers:{'content-type':'application/json',cookie:'virgin42_session='+token}});
    const result=await response.json();
    assert.equal(response.status,status,JSON.stringify(result));
    return result;
  };
  const start=Math.floor(Date.now()/1000)-72000;
  const route=[[[55.12,37.1],[55.13,37.11]]];
  const sample={healthId:randomUUID(),distanceM:5062,durationSec:1812,start};
  const upload={accountId:owner,provider:'health-connect',runs:[sample]};
  const watch=async run=>db.transaction(async tx=>{
    await tx.query('SELECT id FROM accounts WHERE id=$1 FOR UPDATE',[owner]);
    return importTrainings(tx,owner,{accountId:owner,runs:[{...run,vendor:'coros'}]},'coros');
  });
  const list=async()=> (await db.query('SELECT * FROM trainings WHERE owner_id=$1 ORDER BY import_start',[owner])).rows;
  await post(upload,401,'invalid');
  await post({...upload,accountId:randomUUID()},409);
  await post({...upload,provider:'coros'},400);
  await post({...upload,runs:Array(9).fill(sample)},400);
  await post({...upload,runs:[sample,{...sample,healthId:randomUUID(),distanceM:0}]},400);
  assert.equal((await list()).length,0);
  const receipts=await Promise.all([post(upload),post(upload)]);
  assert.equal(receipts[0].inserted+receipts[1].inserted,1);
  assert.equal((await watch({...sample,corosLabel:'811',start:start+2,distanceM:5067,route})).duplicates,1);
  let [stored]=await list();
  assert.equal(stored.coros_label,'811');
  assert.equal(stored.share_route,false);
  assert.deepEqual(stored.route,route);
  assert.equal(stored.id.includes(sample.healthId),false);
  await applyChange(db,owner,randomUUID(),{type:'training.save',id:stored.id,version:stored.version,
    date:stored.day instanceof Date ? stored.day.toISOString().slice(0,10) : stored.day,
    distanceM:5400,durationSec:1800,note:'Исправлено'});
  await post({...upload,runs:[{...sample,distanceM:5900}]});
  assert.equal((await list())[0].distance_m,5400);
  await applyChange(db,owner,randomUUID(),{type:'training.delete',id:stored.id,version:stored.version+1});
  assert.equal((await post(upload)).inserted,0);
  await watch({...sample,corosLabel:'812',start:start+3600});
  const apple={accountId:owner,provider:'apple-health',runs:[{...sample,start:start+3601,route,
    healthId:randomUUID(),distanceM:5059,mapAudience:'all',vendor:'gps',eventId:'forged'}]};
  assert.equal((await post(apple)).duplicates,1);
  stored=(await list())[1];
  assert.equal(stored.import_vendor,'coros');
  assert.deepEqual(stored.route,route);
  assert.equal(stored.public_route,false);
  const other={...sample,start:start+7200,healthId:randomUUID(),route};
  assert.equal((await post({...apple,runs:[other]})).inserted,1);
  assert.equal((await post({...upload,runs:[{...other,healthId:randomUUID(),distanceM:5061}]})).duplicates,1);
  const rows=await list();
  assert.equal(rows.length,3);
  assert.equal(rows[2].import_vendor,'apple-health');
  assert.equal(rows[2].share_route,false);
  assert.equal(rows[2].event_id,null);
  await post({},200,session,'logout');
  await post(upload,401);
});
