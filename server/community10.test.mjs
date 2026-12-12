import test from 'node:test';import assert from 'node:assert/strict';import {randomUUID as id} from 'node:crypto';import {EventEmitter} from 'node:events';
import {openDatabase} from './database.mjs';import {applyChange,snapshot} from './workspace.mjs';import {groupInbox,memberPlatform} from './group-requests.mjs';import {registrationInvite} from './invitations.mjs';import {groupChallenges} from './challenges.mjs';import {coach} from './coach.mjs';import {todayInMoscow,addDays} from '../src/domain/analytics.ts';import {pasteInvitation,readInvitation,openAndroidUrl} from '../src/domain/install.ts';
const today=todayInMoscow();async function setup(t){const db=await openDatabase();t.after(()=>db.close());const person=async()=>{const u=id();await db.query('INSERT INTO accounts(id,login,login_key,email,email_key,password_hash,name) VALUES($1,$1,$1,$1,$1,$1,$1)',[u]);return u};const a=await person(),b=await person(),x=await person(),g=id(),cmd=(u,c)=>applyChange(db,u,id(),c,'android-web'),snap=async u=>(await snapshot(db,u)).state;await cmd(a,{type:'group.create',id:g,name:'Лесной клуб',description:''});return {db,a,b,x,g,cmd,snap,person}}
test('install links keep the exact invitation and accept only genuine Virgin42 destinations for pasting',()=>{
 for(const kind of ['join','contest','event']){const code='t_0123456789',url='https://vergin42.ru/'+kind+'/'+code;assert.deepEqual(pasteInvitation(url),{kind,code});assert.deepEqual(pasteInvitation(url.replace('vergin42.ru','master-running.com')),{kind,code});assert.deepEqual(readInvitation(new URL('https://vergin42.ru/?'+kind+'='+code)),{kind,code});assert.ok(openAndroidUrl({kind,code}).startsWith('intent://master-running.com/'+kind+'/'+code+'#Intent;'));assert.ok(openAndroidUrl({kind,code}).includes(encodeURIComponent(url.replace('vergin42.ru','master-running.com')+'?appReturn=1')))}
 for(const s of ['https://example.com/join/ABCDEFGHIJK','https://vergin42.ru.evil/join/ABCDEFGHIJK','app://join/ABCDEFGHIJK','https://vergin42.ru/?join=ABCDEFGHIJK&event=ABCDEFGHIJK','https://vergin42.ru/join/bad'])assert.equal(pasteInvitation(s),null);
});
test('approvals cover registration, existing accounts, private links and the catalog with owner-only history of actions',async t=>{const {db,a,b,x,g,cmd,snap}=await setup(t);const code=(await snap(a)).groups[0].inviteCode;await cmd(a,{type:'group.approval',groupId:g,enabled:true});await db.transaction(tx=>registrationInvite(tx,b,{kind:'join',code},'android-app'));await cmd(b,{type:'group.join.open',id:g});assert.deepEqual((await snap(b)).groups,[]);assert.equal((await snap(b)).joinRequests.length,1);assert.equal((await groupInbox(db,a,g)).requests.items.length,1);await assert.rejects(groupInbox(db,b,g),e=>e.status===403);await assert.rejects(cmd(x,{type:'group.request.review',groupId:g,userId:b,approve:true}),e=>e.status===403);await cmd(a,{type:'group.request.review',groupId:g,userId:b,approve:true});assert.ok((await snap(b)).groups.some(v=>v.id===g));let log=(await groupInbox(db,a,g)).history.items;assert.ok(log.some(v=>v.action==='joined'&&v.platform==='android-app'&&v.via==='registration'));await cmd(x,{type:'group.join',code});await cmd(x,{type:'group.request.cancel',groupId:g});assert.equal((await snap(x)).joinRequests.length,0);await cmd(x,{type:'group.join',code});await cmd(a,{type:'group.request.review',groupId:g,userId:x,approve:false});await assert.rejects(cmd(x,{type:'group.join',code}),e=>e.status===429);await cmd(a,{type:'group.rotate',id:g});await assert.rejects(cmd(x,{type:'group.join',code}),e=>e.status===404);assert.equal(memberPlatform('Android 15 Virgin42/0.10.0'),'android-app');assert.ok((await groupInbox(db,a,g)).history.items.some(r=>r.action==='rotated'));});
test('challenge only counts enrolled runners, current dates, earned badge and reverses a deleted run',async t=>{const {db,a,b,x,g,cmd}=await setup(t),cid=id(),run=id();await cmd(b,{type:'group.join.open',id:g});const c={type:'challenge.create',groupId:g,id:cid,title:'Лесная неделя',metric:'distance',target:5000,badge:'summit',start:today,end:addDays(today,5)};await assert.rejects(cmd(b,c),e=>e.status===403);await cmd(a,c);await assert.rejects(groupChallenges(db,x,g),e=>e.status===403);await cmd(b,{type:'challenge.join',id:cid,join:true});const training={type:'training.save',id:run,date:today,distanceM:5100,durationSec:null,note:''};await cmd(b,training);await cmd(a,{...training,id:id(),distanceM:20000});const first=(await groupChallenges(db,b,g)).items[0];assert.deepEqual([first.mine,first.participants,first.finished,first.badge],[5100,1,1,'summit']);await cmd(b,{type:'training.delete',id:run,version:1});assert.equal((await groupChallenges(db,b,g)).items[0].finished,0);});
test('both DeepSeek models use one quota, remember the mode, keep only final output, search and restore only own dialogs',async t=>{const {db,a,b}=await setup(t),calls=[];const svc=coach(db,{VIRGIN42_DEEPSEEK_KEY:'fixture'},async (u,req)=>{calls.push(JSON.parse(req.body));return new Response('data: '+JSON.stringify({choices:[{delta:{reasoning_content:'hidden'}}]})+'\n\ndata: '+JSON.stringify({choices:[{delta:{content:'Ответ тренера'}}],usage:{prompt_tokens:35,completion_tokens:8}})+'\n\ndata: [DONE]\n\n')});const {id:ch}=await svc.edit(a,{action:'new',title:'',context:false});const res=()=>Object.assign(new EventEmitter(),{destroyed:false,writableEnded:false,writeHead(){},write(){},end(){this.writableEnded=true}});await svc.stream(a,{id:ch,message:'Тренировки в лесу'},res());await svc.edit(a,{action:'model',id:ch,mode:'pro'});await svc.stream(a,{id:ch,message:'Как рассчитать темп?'},res());assert.deepEqual(calls.map(c=>[c.model,c.thinking.type]),[['deepseek-flash','disabled'],['deepseek-v4-pro','enabled']]);assert.ok(!calls[0].messages[0].content.includes('Агрегаты бегуна'));const out=await svc.details(a,ch);assert.equal(out[3].model,'deepseek-v4-pro');assert.ok(!JSON.stringify(out).includes('hidden'));assert.equal((await svc.list(a,'рассчитать')).chats[0].title,'Тренировки в лесу');assert.equal((await svc.list(b,'лесу')).chats.length,0);await svc.edit(a,{action:'delete',id:ch});assert.equal((await svc.list(a)).chats.length,0);await assert.rejects(svc.details(a,ch));await assert.rejects(svc.edit(b,{action:'restore',id:ch}));await svc.edit(a,{action:'restore',id:ch});assert.equal((await svc.details(a,ch)).length,4);await assert.rejects(svc.edit(a,{action:'model',id:ch,mode:'custom'}));});

test('isolated group profiles, frozen intra and inter-club East/West score with different ids and names and overlapping membership',async t=>{
 const {db,a,b,x,g,cmd,snap,person}=await setup(t),y=await person(),h=id();await cmd(a,{type:'group.create',id:h,name:'Гости',description:''});for(const u of [b,x])await cmd(u,{type:'group.join.open',id:g});for(const u of [x,y])await cmd(u,{type:'group.join.open',id:h});
 const dir=(gid,name)=>({type:'attribute.save',id:id(),groupId:gid,name,options:['Восток','Запад'].map(label=>({id:id(),label,archived:false})),archived:false}),east=dir(g,'Регионы'),guest=dir(h,'Сторона света');await cmd(a,east);await cmd(a,guest);
 const pick=(u,d,i)=>cmd(u,{type:'attribute.choose',id:d.id,valueId:d.options[i].id});await pick(b,east,0);await pick(x,east,1);await pick(x,guest,0);await pick(y,guest,0);
 const contest=(inter)=>({type:'competition.create',id:id(),groupId:g,title:inter?'Между командами':'Внутри команды',metric:'distance',aggregation:'sum',selectedIds:null,attributeId:null,sharedDirectoryId:east.id,start:today,end:addDays(today,2),scope:inter?'inter':'intra',invitedGroups:inter?[h]:[]});
 const inside=contest(false),across=contest(true);await cmd(a,inside);await cmd(a,across);await cmd(a,{type:'competition.team',id:across.id,groupId:h,localDirectoryId:guest.id});
 const run=(u,km)=>cmd(u,{type:'training.save',id:id(),date:today,distanceM:km*1000,durationSec:null,note:''});await run(b,3);await run(x,7);await run(y,5);
 const result=async c=>(await snap(a)).competitions.find(v=>v.id===c.id).standings.map(v=>[v.name,v.value]);
 assert.deepEqual(await result(inside),[['Запад',7000],['Восток',3000]]);assert.deepEqual(await result(across),[['Восток',8000],['Запад',7000]]);await pick(b,east,1);await pick(y,guest,1);assert.deepEqual(await result(across),[['Восток',8000],['Запад',7000]]);
 const outsider=await person();await assert.rejects(cmd(outsider,{type:'competition.join',id:across.id,bucketId:east.options[0].id}),e=>e.status===403);
 const intraData=await contestAnalytics(db,x,inside.id,today),crossData=await contestAnalytics(db,x,across.id,today);
 assert.equal(intraData.own.distance,7000);assert.equal(crossData.own.distance,7000);assert.equal(crossData.own.runs,1);
 assert.deepEqual(Object.values(intraData.trend.at(-1).values).sort((a,b)=>a-b),[3000,7000]);assert.deepEqual(Object.values(crossData.trend.at(-1).values).sort((a,b)=>a-b),[7000,8000]);
 assert.equal(crossData.following,false);await followLead(db,x,across.id,true,today);await contestLeadAlerts(db,today);
 const leadCount=async()=>Number((await db.query("SELECT count(*) AS n FROM notices WHERE owner_id=$1 AND kind='contest.lead'",[x])).rows[0].n);assert.equal(await leadCount(),0);
 const z=await person();await cmd(z,{type:'group.join.open',id:h});await pick(z,guest,1);await cmd(z,{type:'competition.join',id:across.id,asGroup:h,bucketId:east.options[0].id});await run(z,2);assert.deepEqual(await result(across),[['Запад',9000],['Восток',8000]]);
 await contestLeadAlerts(db,today);await contestLeadAlerts(db,today);assert.equal(await leadCount(),1);
 const boardGuest=await person();assert.equal((await contestAnalytics(db,boardGuest,across.id,today)).own,null);await assert.rejects(followLead(db,boardGuest,across.id,true,today),e=>e.status===403);
 await followLead(db,x,across.id,false,today);assert.equal((await contestAnalytics(db,x,across.id,today)).following,false);
 await db.query('UPDATE group_competitions SET start_day=$2 WHERE id=$1',[inside.id,addDays(today,-3)]);
 const hist=id();await cmd(x,{type:'training.save',id:hist,date:addDays(today,-2),distanceM:2000,durationSec:800,note:''});
 const sample=await contestAnalytics(db,x,inside.id,today);assert.deepEqual(sample.trend.map(d=>d.day),[-3,-2,-1,0].map(n=>addDays(today,n)));
 const westId=east.options[1].id;assert.deepEqual(sample.trend.map(d=>d.values[westId]),[0,2000,2000,9000]);assert.equal(sample.own.distance,9000);
 assert.deepEqual(sample.daily.map(d=>d.values[westId]??0),[2000,7000]);assert.equal(sample.daily.at(-1).values[east.options[0].id],3000);
 assert.deepEqual((await contestContributions(db,x,inside.id,westId,addDays(today,-1),today,true)).rows,[]);
 assert.equal((await contestContributions(db,x,inside.id,westId,today,today,true)).rows[0].weight,7000);
 await db.query("UPDATE group_competitions SET aggregation='avg_active' WHERE id=$1",[inside.id]);const avgToday=await contestAnalytics(db,x,inside.id,today);
 assert.equal(avgToday.daily.at(-1).values[westId],7000);assert.equal(avgToday.trend.at(-1).values[westId],9000);
 await db.query("UPDATE group_competitions SET aggregation='sum' WHERE id=$1",[inside.id]);
 const atMiddle=await contestContributions(db,x,inside.id,westId,addDays(today,-1),today);assert.equal(atMiddle.access,true);assert.deepEqual(atMiddle.rows,[{name:x,mine:true,value:2000,weight:2000}]);
 const atEnd=await contestContributions(db,x,inside.id,westId,today,today);assert.equal(atEnd.rows[0].weight,9000);
 const joined=await contestContributions(db,x,across.id,westId,today,today);assert.deepEqual(joined.rows.map(r=>r.weight),[7000,2000]);assert.equal(joined.rows.filter(r=>r.mine).length,1);assert.ok(joined.rows.every(r=>!('id' in r)&&!('email' in r)));
 assert.deepEqual(await contestContributions(db,boardGuest,across.id,westId,today,today),{access:false,rows:[]});
 await assert.rejects(contestContributions(db,x,inside.id,westId,addDays(today,1),today),e=>e.status===400);
 await cmd(b,{type:'training.save',id:id(),date:today,distanceM:1000,durationSec:300,note:''});
 await db.query("UPDATE group_competitions SET metric='pace' WHERE id=$1",[inside.id]);const paced=await contestContributions(db,x,inside.id,east.options[0].id,today,today);assert.equal(paced.rows[0].value,300);assert.equal(paced.rows[0].weight,1000);
 const dailyPace=await contestAnalytics(db,x,inside.id,today);assert.equal(dailyPace.daily.at(-1).values[east.options[0].id],300);assert.equal(dailyPace.daily.at(-1).values[westId],null);assert.equal(dailyPace.trend.at(-1).values[westId],400);
 const closure=addDays(today,4);await finalizeCompetitions(db,x,closure);
 const frozen=await contestAnalytics(db,x,inside.id,closure);assert.equal(frozen.canFollow,false);assert.ok(frozen.trend.length>0);assert.equal(frozen.trend.at(-1).values[east.options[0].id],300);
 const archived=await contestContributions(db,x,inside.id,east.options[0].id,inside.end,closure);assert.equal(archived.rows[0].weight,1000);
 await db.query('UPDATE group_competitions SET private=true WHERE id=$1',[inside.id]);await assert.rejects(contestAnalytics(db,boardGuest,inside.id,today),e=>e.status===404);

});
test('invited team adopts its own directory after consent; private event teams pool only event-linked runs in matching sides',async t=>{
 const {db,a,b,x,g,cmd,snap}=await setup(t),h=id(),e=id();await cmd(b,{type:'group.create',id:h,name:'Горы',description:''});const host={type:'attribute.save',id:id(),groupId:g,name:'Регионы',options:['Восток','Запад'].map(label=>({id:id(),label,archived:false}))};await cmd(a,host);await cmd(a,{type:'attribute.choose',id:host.id,valueId:host.options[0].id});await db.query('UPDATE running_groups SET private=true WHERE id=$1',[g]);
 await cmd(a,{type:'event.create',id:e,groupId:g,title:'Эстафета',directoryId:host.id,inter:true,invitedGroups:[h],date:addDays(today,1),time:'10:00',geo:{lat:55,lon:37},distanceM:5000,location:''});
 assert.ok(!(await snap(x)).events.some(v=>v.id===e));assert.ok(!(await snap(b)).events.some(v=>v.id===e));assert.equal((await snap(b)).eventTeamInvites.length,1);assert.equal((await snap(b)).groups[0].attributes.length,0);
 await cmd(b,{type:'event.team.accept',id:e,groupId:h});const attr=(await snap(b)).groups.find(v=>v.id===h).attributes[0];assert.equal(attr.name,'Регионы');assert.notEqual(attr.id,host.id);
 await cmd(b,{type:'attribute.choose',id:attr.id,valueId:attr.options[0].id});await cmd(b,{type:'event.join',id:e,join:true});
 const ev=(await snap(a)).events.find(v=>v.id===e);assert.equal(ev.scoringTeams.filter(v=>v.accepted).length,2);assert.equal(ev.scoreRows[0].people,2);
 await db.query('UPDATE run_events SET day=$1 WHERE id=$2',[today,e]);
 await db.query("UPDATE run_events SET start_clock='23:59' WHERE id=$1",[e]);for(const [u,m] of [[a,3100],[b,5200]])await cmd(u,{type:'training.save',id:id(),date:today,distanceM:m,eventId:e,durationSec:null,note:''});await cmd(a,{type:'training.save',id:id(),date:today,distanceM:99999,durationSec:null,note:''});assert.equal((await snap(b)).events.find(v=>v.id===e).scoreRows[0].distance,8300);await assert.rejects(cmd(x,{type:'attribute.choose',id:attr.id,valueId:attr.options[0].id}),e=>e.status===403);
});
import {contestAnalytics,contestContributions,followLead,contestLeadAlerts} from './contest-board.mjs';

import {finalizeCompetitions} from './competitions.mjs';

test('individual standings and visible history are separate from private workouts', async t => {
  const {db,a,b,x,g,cmd,snap}=await setup(t);
  const group=(await snap(a)).groups[0];
  await cmd(b,{type:'group.join',code:group.inviteCode});
  const cid=id();
  await cmd(a,{type:'competition.create',id:cid,groupId:g,title:'Open leaderboard',metric:'distance',
    aggregation:'sum',selectedIds:null,attributeId:null,start:today,end:addDays(today,7),scope:'intra'});
  const run=mapAudience=>cmd(b,{type:'training.save',id:id(),date:today,distanceM:4200,durationSec:1500,note:'',mapAudience});
  await run('group');
  const shared=await contestAnalytics(db,a,cid,today);
  assert.equal(shared.trend.at(-1).values[b],4200);
  assert.equal(shared.canFollow,false);
  const spectator=await contestAnalytics(db,x,cid,today);
  assert.equal(spectator.finalOnly,true);
  assert.equal(spectator.daily.length,0);
  await run('private');
  const restricted=await contestAnalytics(db,a,cid,today);
  assert.equal(restricted.trend.at(-1).values[b],undefined);
  assert.ok(restricted.daily.every(row=>row.values[b]===undefined));
  assert.equal((await contestAnalytics(db,b,cid,today)).trend.at(-1).values[b],8400);
  const visible=(await snap(a)).competitions.find(c=>c.id===cid);
  assert.equal(visible.standings.find(v=>v.id===b).value,8400);
  assert.deepEqual((await snapshot(db,a)).stats.week[b].dailyMetres,{[today]:4200});
  await db.query('UPDATE accounts SET hide_map_runs=true WHERE id=$1',[b]);
  assert.deepEqual((await snapshot(db,a)).stats.week[b].dailyMetres,{});
});
