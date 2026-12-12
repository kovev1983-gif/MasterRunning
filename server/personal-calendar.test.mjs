import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID as id} from 'node:crypto';
import {openDatabase} from './database.mjs';
import {toolsRead,toolsWrite} from './running-tools.mjs';
import {saveRows} from './race-calendar.mjs';
import {addDays,todayInMoscow} from '../src/domain/analytics.ts';
test('personal monthly calendar persists private schedules, historical starts and distance choices',async t=>{
 const db=await openDatabase();t.after(()=>db.close());
 const user=async()=>{const u=id();await db.query('INSERT INTO accounts(id,login,login_key,email,email_key,password_hash,name) VALUES($1,$1,$1,$1,$1,$1,$1)',[u]);return u};
 const me=await user(),peer=await user(),date='2026-12-06',month='2026-12',read=(u,m=month)=>toolsRead(db,u,'personal-month',new URLSearchParams({month:m})),write=(u,c)=>toolsWrite(db,u,'personal-month',c),status=n=>e=>e.status===n;
 const add={id:id(),action:'save',date,title:'До парка',time:'08:30',distanceM:5000,version:0};
 await t.test('own dated plan persists with optimistic versions and independent month projections',async()=>{
   await write(me,add);assert.equal((await read(me)).personal[0].distanceM,5000);assert.deepEqual((await read(peer)).personal,[]);assert.deepEqual((await read(me,'2027-01')).personal,[]);
   await assert.rejects(write(peer,{...add,version:1}),status(404));await assert.rejects(write(me,{...add,time:'25:00',version:1}),status(400));await assert.rejects(read(me,'2026-13'),status(400));
   await write(me,{...add,version:1,distanceM:6000});await assert.rejects(write(me,{...add,version:1}),status(409));
   await assert.rejects(write(peer,{id:add.id,action:'remove',version:2}),status(404));
 });
 await t.test('only an own real same-day journal run may be linked; removal or moving a plan preserves the recorded workout',async()=>{
   const own=id(),other=id(),diff=id(),newPlan={...add,id:id()};
   for(const [i,u,d] of [[own,me,date],[other,peer,date],[diff,me,'2026-12-07']])await db.query('INSERT INTO trainings(id,owner_id,day,distance_m) VALUES($1,$2,$3,4900)',[i,u,d]);
   const link={action:'link',id:add.id,version:2};await assert.rejects(write(me,{...link,trainingId:other}),status(400));await assert.rejects(write(me,{...link,trainingId:diff}),status(400));
   await write(me,{...link,trainingId:own});assert.equal((await read(me)).personal[0].trainingId,own);await write(me,newPlan);
   await assert.rejects(write(me,{action:'link',id:newPlan.id,version:1,trainingId:own}),status(409));
   await write(me,{...add,version:3,date:'2027-01-02'});assert.equal((await read(me,'2027-01')).personal[0].trainingId,null);
   await write(me,{action:'remove',id:add.id,version:4});assert.deepEqual((await read(me,'2027-01')).personal,[]);assert.equal((await db.query('SELECT distance_m FROM trainings WHERE id=$1',[own])).rows[0].distance_m,4900);
 });
 await t.test('past saved races remain in personal history and saved multi-distance starts have a private valid distance and day',async()=>{
   const start=addDays(todayInMoscow(),20),base={id:id(),source:'begy',url:'https://begy.app/events/personal-qa',title:'Клубный старт',city:'Москва',kind:'race',country:'Россия',region:'Москва',day:start,endDate:addDays(start,2),international:false,price:null,distances:[5000,10000],checkedAt:new Date().toISOString()};
   await saveRows(db,[base]);await toolsWrite(db,me,'calendar',{action:'add',id:base.id});
   const otherDay=addDays(start,1),c={id:base.id,action:'race-distance',date:otherDay,distanceM:10000};
   await assert.rejects(write(peer,c),status(404));await assert.rejects(write(me,{...c,distanceM:42195}),status(400));await assert.rejects(write(me,{...c,date:addDays(start,6)}),status(400));await write(me,c);
   assert.equal((await read(me,otherDay.slice(0,7))).races[0].chosenM,10000);assert.deepEqual((await read(peer,otherDay.slice(0,7))).races,[]);
   const past={...base,day:'2025-01-30',endDate:'2025-02-02'};await db.query('UPDATE external_races SET day=$2,details=$3 WHERE id=$1',[base.id,past.day,JSON.stringify(past)]);
   const historical=(await read(me,'2025-02')).races;assert.equal(historical.length,1);assert.equal(historical[0].chosenM,null);assert.equal(historical[0].unconfirmed,false);
 });
});
