import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID as id} from 'node:crypto';
import {openDatabase} from './database.mjs';
import {applyChange,snapshot} from './workspace.mjs';
import {onlineRace} from './online-races.mjs';
import {wallTime,eventClock} from '../src/domain/event-time.ts';
import {elapsedSeconds,runnerState,raceTime} from '../src/domain/online-race.ts';

async function fixture(t,{teams=false}={}) {
  const db=await openDatabase();t.after(()=>db.close());
  const [a,b,other,g,event,dir,east,west]=Array.from({length:8},()=>id());
  for(const [user,name] of [[a,'Анна'],[b,'Борис'],[other,'Вера']]) {
    await db.query("INSERT INTO accounts(id,login,login_key,email,email_key,password_hash,name) VALUES($1,$1,$1,$1||'@qa.invalid',$1||'@qa.invalid','unused',$2)",[user,name]);
  }
  const act=(user,cmd)=>applyChange(db,user,id(),cmd);
  await act(a,{type:'group.create',id:g,name:'Бегаем вместе',description:'',private:true});
  const club=(await snapshot(db,a)).state.groups[0];await act(b,{type:'group.join',code:club.inviteCode});
  if(teams) {
    await act(a,{type:'attribute.save',groupId:g,id:dir,name:'Стороны',options:[{id:east,label:'Восток'},{id:west,label:'Запад'}]});
    await act(a,{type:'attribute.choose',id:dir,valueId:east});await act(b,{type:'attribute.choose',id:dir,valueId:west});
  }
  const start=Math.ceil((Date.now()+86400000)/60000)*60000, zone='Asia/Novosibirsk';
  const draft={type:'event.create',id:event,groupId:g,audience:'group',title:'Общий старт',...wallTime(new Date(start),zone),
    timeZone:zone,onlineMinutes:180,distanceM:5000,...(teams?{directoryId:dir}:{})};
  await act(a,draft);
  const race=(user,action,trainingId)=>onlineRace(db,user,event,action?{action,trainingId}:null);
  t.mock.timers.enable({apis:['Date'],now:start-60000});
  return {db,a,b,other,g,event,act,race,start,draft,at:ms=>t.mock.timers.setTime(ms)};
}

test('shared gun time survives returning, a late start is personal, repeat commands do not change elapsed time',async t=>{
  const {a,b,event,act,race,start,at}=await fixture(t,{teams:true});
  await assert.rejects(race(b,'ready'),/присоединись/);
  await act(b,{type:'event.join',id:event,join:true});
  await race(a,'ready');await race(a,'unready');await race(a,'ready');
  const before=await race(b);
  assert.equal(before.startsAt,start);assert.equal(before.endsAt,start+180*60000);
  assert.equal(runnerState(before.runners[0],before.endsAt,start-1),'ready');
  await assert.rejects(race(b,'start'),/отведённое/);
  at(start+23000);
  let room=await race(a),host=room.runners.find(p=>p.self);
  assert.equal(host.startedAt,start);assert.equal(runnerState(host,room.endsAt,room.serverNow),'running');
  assert.equal(raceTime(elapsedSeconds(host,room.serverNow)),'00:00:23');
  await assert.rejects(act(a,{type:'event.join',id:event,join:false}),/уже стартовал/);
  await race(b,'start');at(start+1000000);await race(b,'start');await race(a,'finish');await race(b,'finish');
  at(start+1100000);room=await race(b,'finish');
  assert.deepEqual(room.runners.map(p=>elapsedSeconds(p,room.serverNow)).sort((x,y)=>x-y),[977,1000]);
  assert.deepEqual(room.teams.map(t=>[t.people,t.finished]),[[1,1],[1,1]]);
  assert.equal(room.runners.filter(r=>r.finishedAt).length,2);
});

test('closed audiences protect the room and its actions, a new online event has no map coordinates',async t=>{
  const {db,a,b,other,event,g,start,act,race,draft,at}=await fixture(t);
  await assert.rejects(race(other),err=>err.status===404);await assert.rejects(race(other,'start'),err=>err.status===404);
  const e=(await snapshot(db,b)).state.events.find(v=>v.id===event);
  assert.equal(e.geo,undefined);assert.equal(e.onlineMinutes,180);assert.deepEqual(eventClock(e,'Asia/Tokyo').time,wallTime(new Date(start),'Asia/Tokyo').time);
  assert.ok(!(await snapshot(db,other)).state.events.some(e=>e.id===event));
  await assert.rejects(act(a,{...draft,id:id(),onlineMinutes:undefined}),/точку/);
  await act(b,{type:'event.join',id:event,join:true});await race(b,'ready');
  at(start+12000);await race(b,'withdraw');await race(b,'withdraw');await assert.rejects(race(b,'finish'),/сохранён/);
  await db.query('DELETE FROM memberships WHERE user_id=$1 AND group_id=$2',[b,g]);
  await assert.rejects(race(b),err=>err.status===404);
  at(start+181*60000);
  assert.equal((await snapshot(db,a)).state.events.find(x=>x.id===event).status,'finished');
  await assert.rejects(act(a,{type:'event.join',id:event,join:true}),/закрыто/);
});

test('one eligible watch recording can arrive after cutoff, two partial runs cannot be combined, GPS stays private',async t=>{
  const {db,a,b,event,act,race,start,at}=await fixture(t);
  await act(b,{type:'event.join',id:event,join:true});await race(a,'ready');
  const insert=async (owner,metres,sec,offset)=>{
    const key=id();await db.query(`INSERT INTO trainings(id,owner_id,day,distance_m,duration_sec,import_start,import_distance_m,import_vendor,share_route,public_route)
      VALUES($1,$2,$3,$4,$5,$6,$4,'gps',false,false)`,[key,owner,wallTime(new Date(start),'Europe/Moscow').date,metres,sec,start/1000+offset]);return key;
  };
  const part=await insert(a,2500,700,60);await insert(a,2500,720,900);
  const valid=await insert(a,5032,1540,45),long=await insert(a,6100,1800,40);
  await insert(a,5000,1400,-60);await insert(a,5000,1000,10750);
  at(start+1700000);await race(a,'finish');assert.deepEqual((await race(b)).choices,[]);
  at(start+181*60000);
  const choices=(await race(a)).choices;assert.deepEqual(choices.map(t=>t.id),[valid]);
  await assert.rejects(race(b,'training',valid),/подходящую/);await assert.rejects(race(a,'training',part),/подходящую/);
  await assert.rejects(race(a,'training',long),/подходящую/);
  const r=(await race(a,'training',valid)).runners.find(r=>r.self);
  assert.equal(r.fromTraining,true);assert.equal(elapsedSeconds(r,start),1540);assert.equal((await race(a,'training',valid)).runners.length,2);
  const other=await race(b);assert.ok(!JSON.stringify(other).includes(valid));assert.ok(!('route' in other.runners[0]));
  await act(a,{type:'event.publish',id:event});
  assert.equal((await race(a)).published,true);
  await insert(b,5000,1000,50);
  assert.equal((await race(b)).choices.length,0);
});
