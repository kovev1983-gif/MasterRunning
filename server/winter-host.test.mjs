import test from 'node:test';
import assert from 'node:assert/strict';import {randomUUID as uid} from 'node:crypto';import {readFile} from 'node:fs/promises';
import {openDatabase} from './database.mjs';import {applyChange} from './workspace.mjs';import {eventHostPhoto,eventList} from './events.mjs';
import {addDays,todayInMoscow} from '../src/domain/analytics.ts';import {winterSeason} from '../src/domain/winter.ts';import {isStickerFile,stickerId} from './sport-art.mjs';
test('the winter edition leaves the sticker available all year',()=>{for(const d of ['2026-12-01','2026-12-31','2027-01-08'])assert.ok(winterSeason(d));for(const d of ['2026-11-30','2027-01-09','2027-07-04'])assert.ok(!winterSeason(d));assert.equal(stickerId('winter-01'),'winter-01');assert.ok(isStickerFile('stickers/v1/winter-01.webp'))});
test('organizer portrait follows public, club and personal start access independently of RSVP',async t=>{
 const db=await openDatabase();t.after(()=>db.close());const a=uid(),b=uid(),x=uid(),g=uid(),doit=(u,c)=>applyChange(db,u,uid(),c);
 for(const u of [a,b,x])await db.query('INSERT INTO accounts(id,login,login_key,email,email_key,password_hash,name) VALUES($1,$1,$1,$1,$1,$1,$1)',[u]);
 const jpg=await readFile(new URL('./fixtures/sport-badge.jpg',import.meta.url));
 await db.query('UPDATE accounts SET avatar=$2,name=$3 WHERE id=$1',[a,jpg.toString('base64'),'Организатор Теста']);
 await doit(a,{type:'group.create',id:g,name:'Тестовый клуб',description:''});await doit(b,{type:'group.join.open',id:g});
 async function create(actor,extra){const id=uid();await doit(actor,{type:'event.create',id,title:'Плановый забег',date:addDays(todayInMoscow(),1),time:'11:00',geo:{lat:55,lon:37},location:'Сбор',distanceM:2000,...extra});return id}
 const pub=await create(a,{groupId:g,audience:'all'}),club=await create(a,{groupId:g,audience:'group'}),pair=await create(a,{invitee:b}),plain=await create(b,{groupId:g,audience:'all'});
 await doit(a,{type:'event.join',id:pub,join:false});const outsider=await eventList(db,x),e=outsider.find(i=>i.id===pub);assert.equal(e.organizer.name,'Организатор Теста');assert.ok(e.organizer.photo.includes('/'+pub+'/photo?v='));assert.equal(e.roster.length,0);assert.deepEqual(await eventHostPhoto(db,x,pub),jpg);
 assert.ok(!outsider.some(i=>i.id===club||i.id===pair));for(const k of [club,pair]){await assert.rejects(eventHostPhoto(db,x,k),{status:404});assert.deepEqual(await eventHostPhoto(db,b,k),jpg)}
 assert.equal(outsider.find(i=>i.id===plain).organizer.photo,undefined);await assert.rejects(eventHostPhoto(db,x,plain),{status:404});
});
