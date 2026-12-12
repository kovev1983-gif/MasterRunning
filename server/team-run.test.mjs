import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID as id} from 'node:crypto';
import {openDatabase} from './database.mjs';
import {applyChange,snapshot} from './workspace.mjs';
import {contestAnalytics,contestContributions} from './contest-board.mjs';
import {contestPreview} from './club-access.mjs';
import {addDays,todayInMoscow} from '../src/domain/analytics.ts';
import {eventClock} from '../src/domain/event-time.ts';

async function setup(t){
 const db=await openDatabase();t.after(()=>db.close());
 async function runner(name){const key=id();await db.query("INSERT INTO accounts(id,login,login_key,email,email_key,password_hash,name) VALUES($1,$2,$2,$2||'@qa.invalid',$2||'@qa.invalid','unused',$2)",[key,name]);return key}
 const act=(who,c,request=id())=>applyChange(db,who,request,c);
 const a=await runner('alice'),b=await runner('boris'),late=await runner('new-member'),outside=await runner('outside'),g=id(),dir=id(),east=id(),west=id(),today=todayInMoscow();
 await act(a,{type:'group.create',id:g,name:'Беговой клуб',description:''});
 await act(b,{type:'group.join.open',id:g});
 const directory=(groupId,attr,left,right)=>({type:'attribute.save',id:attr,groupId,name:'Регион',options:[{id:left,label:'Восток'},{id:right,label:'Запад'}]});
 await act(a,directory(g,dir,east,west));
 const side=(option)=>({type:'attribute.choose',id:dir,valueId:option});
 await act(a,side(east));await act(b,side(west));
 const create=(metric,extra={})=>({type:'competition.create',id:id(),groupId:g,title:'Восток — Запад',metric,aggregation:'sum',sharedDirectoryId:dir,start:today,end:addDays(today,5),...extra});
 const training=(distanceM)=>({type:'training.save',id:id(),date:today,distanceM,durationSec:1500,note:'',scoreImpact:true});
 return {db,act,a,b,late,outside,g,dir,east,west,today,directory,create,training};
}

test('official turnout counts each runner once, pins the starting denominator, and explains the saved run',async t=>{
 const {db,act,a,b,late,g,dir,east,west,today,create,training}=await setup(t);
 await act(late,{type:'group.join.open',id:g});await act(late,{type:'attribute.choose',id:dir,valueId:east});
 const turnout=create('participation'),distance=create('distance');await act(a,turnout);await act(a,distance);
 const run=training(5000),request=id(),receipt=await act(a,run,request);
 assert.deepEqual(await act(a,run,request),receipt);
 const score=(r,c)=>r.scoreImpact.find(i=>i.id===c.id);
 assert.equal(score(receipt,turnout).after,50);assert.equal(score(receipt,turnout).before,0);
 assert.equal(score(receipt,distance).marginAfter,5000);
 const second=score(await act(a,training(3500)),turnout);assert.equal(second.before,50);assert.equal(second.after,50);
 await act(b,training(2000));await act(late,training(1500));
 let c=(await snapshot(db,a)).state.competitions.find(v=>v.id===turnout.id);
 assert.deepEqual(c.standings.map(r=>r.rank),[1,1]);
 assert.equal(c.standings.find(r=>r.id===east).rosterSize,2);assert.equal(c.standings.find(r=>r.id===west).rosterSize,1);
 const graph=await contestAnalytics(db,a,turnout.id,today);
 assert.equal(graph.trend.at(-1).values[east],100);assert.equal(graph.daily.at(-1).values[west],100);
 const details=await contestContributions(db,a,turnout.id,east,today,today,false);
 assert.deepEqual(details.rows.map(r=>[r.weight,r.value]),[[1,50],[1,50]]);
 await act(a,{type:'competition.moderate',id:turnout.id,userId:late,restore:false,reason:'Проверка состава'});
 c=(await snapshot(db,a)).state.competitions.find(v=>v.id===turnout.id);
 assert.equal(c.standings.find(r=>r.id===east).value,50);assert.equal(c.standings.find(r=>r.id===west).rank,1);
 assert.equal((await contestAnalytics(db,a,turnout.id,today)).trend.at(-1).values[east],50);
 await act(a,{type:'training.delete',id:run.id,version:1});
 assert.equal((await contestAnalytics(db,a,turnout.id,today)).trend.at(-1).values[east],50);
});

test('inline enrollment writes only the joined group profile and preserves the existing side',async t=>{
 const {db,act,a,late,outside,g,dir,east,west,create}=await setup(t);
 const race=create('distance'),locked=create('participation');await act(a,race);await act(a,locked);
 await act(late,{type:'group.join.open',id:g});
 const find=async()=> (await snapshot(db,late)).state.competitions.find(c=>c.id===race.id);
 const before=await find();assert.equal(before.entryDirectories[0].selected,null);
 assert.deepEqual(before.entryDirectories[0].options.map(x=>x.id),[east,west]);
 const join={type:'competition.join',id:race.id,asGroup:g,directoryOptionId:west};
 await assert.rejects(act(outside,join));await assert.rejects(act(late,{...join,id:locked.id}),/зафиксирован/);
 await act(late,{type:'competition.invite',code:before.inviteCode,asGroup:g,directoryOptionId:west});
 await act(late,{...join,directoryOptionId:east});
 const result=await find();assert.equal(result.entryDirectories[0].selected,west);
 assert.equal(result.standings.find(r=>r.memberIds.includes(late)).id,west);
 assert.equal((await contestPreview(db,before.inviteCode,late)).directories[0].selected,west);
 assert.deepEqual((await contestPreview(db,before.inviteCode)).directories,[]);
 assert.equal((await db.query('SELECT count(*)::int n FROM group_attribute_choices WHERE attribute_id=$1 AND user_id=$2',[dir,late])).rows[0].n,1);
});

test('intergroup sides map canonical choices to the representing club, turnout freezes when second team accepts',async t=>{
 const {db,act,a,b,late,outside,g,dir,east,west,today,directory,create,training}=await setup(t);
 const h=id(),local=id(),left=id(),right=id();await act(outside,{type:'group.create',id:h,name:'Второй клуб',description:''});
 await act(outside,directory(h,local,left,right));await act(outside,{type:'attribute.choose',id:local,valueId:right});
 const distance=create('distance',{scope:'inter',invitedGroups:[h]}),turnout=create('participation',{scope:'inter',invitedGroups:[h]});
 for(const c of [distance,turnout]){await act(a,c);await act(outside,{type:'competition.team',id:c.id,groupId:h,localDirectoryId:local})}
 await act(late,{type:'group.join.open',id:h});
 await act(late,{type:'competition.join',id:distance.id,asGroup:h,directoryOptionId:east});
 const data=await snapshot(db,late),c=data.state.competitions.find(v=>v.id===distance.id);
 assert.equal(c.standings.find(r=>r.memberIds.includes(late)).id,east);
 assert.equal(data.state.groups.find(v=>v.id===h).attributes.find(v=>v.id===local).choices[late],left);
 await assert.rejects(act(late,{type:'competition.join',id:turnout.id,asGroup:h,directoryOptionId:west}),/зафиксирован/);
 const receipt=await act(outside,training(4000));assert.equal(receipt.scoreImpact.find(s=>s.id===turnout.id).after,50);
 const trend=await contestAnalytics(db,b,turnout.id,today);assert.equal(trend.trend.at(-1).values[west],50);
});

test('a venue-local group start and a legacy Moscow input describe the correct absolute instant',async t=>{
 const {db,act,a,g,today}=await setup(t),day=addDays(today,4);
 const form={type:'event.create',id:id(),title:'Утро в Новосибирске',date:day,time:'00:30',timeZone:'Asia/Novosibirsk',groupId:g,geo:{lat:55.03,lon:82.92},distanceM:5000};
 await act(a,form);const legacy={...form,id:id(),timeZone:undefined};await act(a,legacy);
 const events=(await snapshot(db,a)).state.events,venue=events.find(e=>e.id===form.id),old=events.find(e=>e.id===legacy.id);
 assert.equal(venue.date,addDays(day,-1));assert.equal(venue.time,'20:30');assert.equal(venue.timeZone,'Asia/Novosibirsk');
 assert.equal(eventClock(venue,'Europe/Moscow').time,'00:30');assert.equal(eventClock(old,'Europe/Moscow').time,'04:30');
});

test('daily turnout and cumulative turnout differ and reimporting a GPS run never adds credit',async t=>{
 const {db,act,a,b,east,west,today,create,training}=await setup(t),yesterday=addDays(today,-1);
 const contest=create('participation',{start:yesterday});await act(a,contest);
 await act(a,{...training(2500),date:yesterday});
 const sample={vendor:'gps',start:Date.parse(today+'T00:00:00+03:00')/1000,distanceM:5700,durationSec:2020};
 const command={type:'training.import',accountId:a,runs:[sample],scoreImpact:true};
 const added=await act(a,command),repeated=await act(a,command);
 assert.equal(added.inserted,1);
 assert.equal(added.scoreImpact[0].before,100);assert.equal(added.scoreImpact[0].after,100);
 assert.equal(repeated.duplicates,1);assert.deepEqual(repeated.scoreImpact,[]);
 await act(b,{...training(3000),date:yesterday});
 const chart=await contestAnalytics(db,a,contest.id,today);
 assert.equal(chart.trend.at(-1).values[west],100);assert.equal(chart.trend.at(-1).values[east],100);
 const daily=chart.daily.find(p=>p.day===today);
 assert.equal(daily.values[east],100);assert.equal(daily.values[west]??0,0);
});
