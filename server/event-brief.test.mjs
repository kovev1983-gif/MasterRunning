import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID as id} from 'node:crypto';
import {openDatabase} from './database.mjs';
import {applyChange,snapshot} from './workspace.mjs';
import {todayInMoscow,addDays} from '../src/domain/analytics.ts';
import {readPace,paceInput,startDateLabel} from '../src/domain/planned-start.ts';
import {DatabaseSync} from 'node:sqlite';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createReverseLookup} from './near-place.mjs';

test('pace format and short dates across New Year',()=>{
 assert.equal(readPace('5:45'),345);assert.equal(paceInput(345),'5:45');assert.equal(readPace(''),null);assert.equal(readPace('999:59'),59999);
 for(const invalid of ['0:00','2:60','-2:40','5:9','5'])assert.throws(()=>readPace(invalid));assert.match(startDateLabel('2027-01-02',2026),/27/);
});
test('reverse lookup respects polygon holes, real radius and inclusive boundaries',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'v42-start-')),file=join(dir,'tiny.sqlite');t.after(()=>rm(dir,{recursive:true,force:true}));const db=new DatabaseSync(file);
 db.exec("CREATE TABLE places(label,area,lat integer,lon integer,kind integer);CREATE INDEX places_grid ON places(CAST(lat/1000 AS INTEGER),CAST(lon/1000 AS INTEGER));CREATE TABLE parks(id INTEGER PRIMARY KEY,label,area,rings);CREATE VIRTUAL TABLE park_bounds USING rtree_i32(id,west,east,south,north);INSERT INTO park_bounds VALUES(1,3700000,3704000,5500000,5504000);INSERT INTO places VALUES('Дом 7','Город',5501901,3701901,1)");
 const ring=(a,b)=>[[3700000+a,5500000+a],[3700000+b,5500000+a],[3700000+b,5500000+b],[3700000+a,5500000+b],[3700000+a,5500000+a]];
 db.prepare("INSERT INTO parks VALUES(1,'Парк','Город',?)").run(JSON.stringify([ring(0,4000),ring(1000,3000)]));db.close();const reverse=createReverseLookup(file);
 try{assert.deepEqual(reverse({lat:55.005,lon:37.005}),{label:'Парк, Город',kind:'park',distanceM:0});assert.equal(reverse({lat:55.019,lon:37.019}).kind,'address');assert.equal(reverse({lat:55,lon:37}).kind,'park');assert.equal(reverse({lat:0,lon:0}),null);assert.throws(()=>reverse({lat:90,lon:0}));}finally{reverse.close()}
});
test('group brief can be read before joining, edited only by organisers and cannot overwrite a newer version',async t=>{
 const db=await openDatabase();t.after(()=>db.close());const [a,b,x,g,k]=Array.from({length:5},()=>id()),act=(user,c)=>applyChange(db,user,id(),c);
 for(const u of [a,b,x])await db.query('INSERT INTO accounts(id,login,login_key,email,email_key,password_hash,name) VALUES($1,$1,$1,$1,$1,$1,$1)',[u]);
 await act(a,{type:'group.create',id:g,name:'Новая группа',description:''});await act(b,{type:'group.join.open',id:g});
 const event={type:'event.create',id:k,title:'Старт',date:addDays(todayInMoscow(),1),time:'10:00',groupId:g,audience:'group',geo:{lat:55,lon:37},location:'Другой вход',distanceM:7500,description:'Ждём всех',plannedPace:345};
 await act(a,event);const read=async user=>(await snapshot(db,user)).state.events.find(e=>e.id===k);
 let e=await read(b);assert.equal(e.description,'Ждём всех');assert.equal(e.plannedPace,345);assert.equal(e.briefVersion,1);assert.equal(e.participantIds.length,1);assert.equal(await read(x),undefined);
 const edit={type:'event.brief',id:k,version:1,description:'Встреча в парке',plannedPace:370};await assert.rejects(act(b,edit),{status:403});
 await act(a,edit);await assert.rejects(act(a,edit),{status:409});await assert.rejects(act(a,{...edit,version:2,plannedPace:0}),{status:400});await assert.rejects(act(a,{...edit,version:2,description:'а'.repeat(1501)}),{status:400});
 await act(b,{type:'event.join',id:k,join:true});await act(b,{type:'event.pace',id:k,seconds:2700});e=await read(b);assert.equal(e.plannedPace,370);assert.equal(e.paceSeconds,2700);assert.equal(e.roster.length,2);
 await db.query('UPDATE memberships SET is_admin=true WHERE group_id=$1 AND user_id=$2',[g,b]);await act(b,{...edit,version:2,description:'',plannedPace:null});e=await read(a);assert.equal(e.description,'');assert.equal(e.plannedPace,undefined);assert.equal(e.briefVersion,3);
});
