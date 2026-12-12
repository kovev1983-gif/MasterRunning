import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID as id} from 'node:crypto';
import {openDatabase} from './database.mjs';
import {applyChange,snapshot} from './workspace.mjs';
import {addDays,todayInMoscow} from '../src/domain/analytics.ts';
test('pace belongs to the participating runner, survives reload, and cannot be set after finish',async t=>{
 const db=await openDatabase();t.after(()=>db.close());const person=async()=>{const u=id();await db.query('INSERT INTO accounts(id,login,login_key,email,email_key,password_hash,name) VALUES($1,$1,$1,$1,$1,$1,$1)',[u]);return u};
 const a=await person(),b=await person(),x=await person(),ev=id(),cmd=(u,c)=>applyChange(db,u,id(),c,'android-web'),pace=(u,seconds)=>cmd(u,{type:'event.pace',id:ev,seconds}),read=async u=>(await snapshot(db,u)).state.events.find(e=>e.id===ev)?.paceSeconds;
 await cmd(a,{type:'event.create',id:ev,title:'Темп по кругу',date:addDays(todayInMoscow(),1),time:'09:00',location:'Парк',geo:{lat:55.75,lon:37.61},distanceM:2150});
 await pace(a,713);await assert.rejects(pace(x,800));assert.equal(await read(x),undefined);await cmd(b,{type:'event.join',id:ev,join:true});await pace(b,750);await assert.rejects(pace(a,0));await assert.rejects(pace(b,172801));assert.equal(await read(a),713);assert.equal(await read(b),750);
 const day=addDays(todayInMoscow(),-1),start=Date.parse(day+'T09:05:00+03:00')/1000;await db.query('UPDATE run_events SET day=$2 WHERE id=$1',[ev,day]);await cmd(a,{type:'training.import',accountId:a,runs:[{vendor:'gps',start,durationSec:10,distanceM:100,eventId:ev}]});assert.equal((await db.query('SELECT event_id FROM trainings WHERE owner_id=$1',[a])).rows[0].event_id,ev);await cmd(a,{type:'event.finish',id:ev});await assert.rejects(pace(a,730));
});
