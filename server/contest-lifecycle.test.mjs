import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID as id} from 'node:crypto';
import {openDatabase} from './database.mjs';
import {snapshot,applyChange} from './workspace.mjs';
import {getDraft,archiveCompetition,contestHistory} from './contest-lifecycle.mjs';
import {contestPreview} from './club-access.mjs';
import {finalizeCompetitions} from './competitions.mjs';
import {todayInMoscow,addDays} from '../src/domain/analytics.ts';
import {contestPhase,winnersFor} from '../src/domain/contest-lifecycle.ts';
const day=todayInMoscow();
async function setup(t){
 const db=await openDatabase();t.after(()=>db.close());
 async function runner(name){const u=id();await db.query('INSERT INTO accounts(id,login,login_key,email,email_key,password_hash,name) VALUES($1,$1,$1,$1,$1,$1,$2)',[u,name]);return u}
 const a=await runner('Организатор'),b=await runner('Капитан гостей'),c=await runner('Бегун гостей'),x=await runner('Зритель');
 const act=(u,v,req=id())=>applyChange(db,u,req,v),snap=async(u,when=day)=>(await snapshot(db,u,when)).state;
 const g=id(),h=id();for(const [u,i,n] of [[a,g,'Стрижи'],[b,h,'Лисы']])await act(u,{type:'group.create',id:i,name:n,description:''});await act(c,{type:'group.join.open',id:h});
 const cid=id(),cmd={type:'competition.create',id:cid,title:'Эстафета',groupId:g,scope:'inter',invitedGroups:[h],start:day,end:addDays(day,3),metric:'distance',aggregation:'sum',private:true};
 const f={title:'',start:'',end:'',metric:'distance',mode:'shared',goal:'',basis:'participants',aggregation:'sum',campCount:2,balanceBy:'distance',invited:[h],selected:null,inter:true,privateContest:true,joinOnly:false,midExit:false,filter:'',badge:{kind:'emote',value:'sonic-ring'}};
 return {db,a,b,c,x,g,h,cid,cmd,f,act,snap};
}
test('incomplete drafts are author-only, keep fields, reject stale edits and publish transactionally without duplicate invitations',async t=>{
 const {db,a,b,c,g,h,cid,cmd,f,act,snap}=await setup(t);
 const save={type:'competition.draft.save',id:cid,groupId:g,version:0,form:f};delete f.badge;
 await act(a,save);const owner=await snap(a);assert.equal(owner.competitionDrafts[0].id,cid);assert.ok(!owner.competitions.some(x=>x.id===cid));
 assert.equal((await snap(b)).contestInvitations.length,0);assert.equal((await snap(b)).competitionDrafts.length,0);
 assert.equal((await db.query('SELECT id FROM messages WHERE id=$1',['competition-'+cid])).rows.length,0);
 await assert.rejects(getDraft(db,b,cid),{status:404});
 await act(c,{type:'group.join.open',id:g});await act(a,{type:'group.admin',groupId:g,userId:c,enabled:true});
 await assert.rejects(getDraft(db,c,cid),{status:404});
 assert.equal((await getDraft(db,a,cid)).form.goal,'');
 const form={...f,title:'Кубок трассы',start:day,end:cmd.end,goal:'12,5',badge:{kind:'emoji',value:'🏃'}};
 await act(a,{...save,form,version:1});assert.deepEqual((await getDraft(db,a,cid)).form,form);
 await assert.rejects(act(a,{...save,version:1}),{status:409});
 await assert.rejects(act(a,{...cmd,draftVersion:1}),{status:409});
 await assert.rejects(act(c,{...cmd,draftVersion:2}),{status:404});
 await assert.rejects(act(a,{...cmd,metric:'invalid',draftVersion:2}),{status:400});assert.equal((await getDraft(db,a,cid)).version,2);
 await assert.rejects(act(a,cmd),{status:409});
 const req=id();await act(a,{...cmd,draftVersion:2,title:form.title},req);await act(a,{...cmd,draftVersion:2,title:form.title},req);
 await assert.rejects(getDraft(db,a,cid),{status:404});assert.equal((await snap(b)).contestInvitations.filter(x=>x.id===cid).length,1);
 const log=await contestHistory(db,a,cid);assert.deepEqual(log.items.map(x=>x.action),['publish_draft','invited','create']);assert.equal(log.items[1].groupName,'Лисы');
 const discard={...save,id:id()};await act(a,discard);await assert.rejects(act(b,{type:'competition.draft.delete',id:discard.id,version:1}),{status:404});await act(a,{type:'competition.draft.delete',id:discard.id,version:1});assert.deepEqual((await snap(a)).competitionDrafts,[]);
});
test('a pending private invitation discloses only its summary to the intended captain, and access follows accept, withdrawal and decline',async t=>{
 const {db,a,b,c,x,g,h,cid,cmd,act,snap}=await setup(t);
 await act(a,{...cmd,start:addDays(day,1)});const invited=await snap(b);
 assert.ok(!invited.competitions.some(z=>z.id===cid));assert.deepEqual(Object.keys(invited.contestInvitations[0]).sort(),['id','organizer','organizerId','team','teamId','title'].sort());
 for(const u of [c,x]){const data=await snap(u);assert.deepEqual(data.contestInvitations,[]);assert.ok(!data.competitions.some(z=>z.id===cid))}
 await assert.rejects(act(c,{type:'competition.team',id:cid,groupId:h}),{status:404});await assert.rejects(contestHistory(db,b,cid),{status:404});
 const outsiderGroup=id();await act(x,{type:'group.create',id:outsiderGroup,name:'Зрители',description:''});
 await assert.rejects(act(x,{type:'competition.team',id:cid,groupId:outsiderGroup}),{status:404});
 await act(b,{type:'competition.team',id:cid,groupId:h});assert.equal((await snap(c)).competitions.find(z=>z.id===cid).phase,'scheduled');assert.equal((await snap(b)).contestInvitations.length,0);
 await assert.rejects(contestHistory(db,b,cid),{status:403});await assert.rejects(act(b,{type:'competition.archive',id:cid}),{status:403});
 await act(b,{type:'competition.team',id:cid,groupId:h,decline:true});assert.ok(!(await snap(c)).competitions.some(z=>z.id===cid));assert.equal((await snap(b)).contestInvitations.length,0);
 const other=id();await act(a,{...cmd,id:other});await act(b,{type:'competition.team',id:other,groupId:h,decline:true});assert.ok(!(await snap(b)).competitions.some(z=>z.id===other));assert.equal((await contestHistory(db,a,other)).items[0].action,'declined');
 const log=await contestHistory(db,a,cid);assert.deepEqual(log.items.map(x=>x.action),['withdrawn','accepted','invited','create']);
 await assert.rejects(act(b,{type:'competition.team',id:cid,groupId:h}),{status:404});
 await assert.rejects(act(x,{type:'competition.team.invite',id:cid,groupId:h}),{status:404});await act(a,{type:'competition.team.invite',id:cid,groupId:h});await act(a,{type:'competition.team.invite',id:cid,groupId:h});assert.equal((await snap(b)).contestInvitations.filter(v=>v.id===cid).length,1);assert.equal((await contestHistory(db,a,cid)).items.filter(v=>v.action==='reinvited').length,1);await act(b,{type:'competition.team',id:cid,groupId:h});assert.ok((await snap(c)).competitions.some(v=>v.id===cid));
});
test('archiving preserves frozen standings and the active/total count, and chat, cancellation and audit pagination remain consistent',async t=>{
 const {db,a,b,c,x,g,h,cid,cmd,act,snap}=await setup(t);
 await act(a,{...cmd,private:false,end:day});await act(b,{type:'competition.team',id:cid,groupId:h});
 const run={type:'training.save',id:id(),date:day,distanceM:5000,durationSec:1800,note:''};await act(b,run);
 let contest=(await snap(a)).competitions.find(z=>z.id===cid);let guest=contest.standings.find(r=>r.id===h);assert.equal(guest.active,1);assert.equal(guest.memberIds.length,2);assert.equal(guest.value,5000);assert.equal(guest.rank,1);
 await assert.rejects(act(a,{type:'competition.archive',id:cid}),{status:409});
 await act(a,{type:'competition.badge',id:cid,badge:{kind:'emoji',value:'🏆'}});await act(a,{type:'competition.rotate',id:cid});
 const tomorrow=addDays(day,1);await finalizeCompetitions(db,null,tomorrow);const before=(await snap(b,tomorrow)).competitions.find(z=>z.id===cid).standings;
 await db.transaction(tx=>archiveCompetition(tx,a,{id:cid},tomorrow));await db.transaction(tx=>archiveCompetition(tx,a,{id:cid},tomorrow));
 const after=(await snap(c,tomorrow)).competitions.find(z=>z.id===cid);assert.equal(after.phase,'archived');assert.deepEqual(after.standings,before);assert.equal((await contestPreview(db,after.inviteCode)).closed,true);
 await assert.rejects(act(x,{type:'competition.invite',code:after.inviteCode}),{status:409});
 const audit=await contestHistory(db,a,cid);assert.ok(audit.items.some(i=>i.action==='badge_changed'));assert.ok(audit.items.some(i=>i.action==='link_rotated'));assert.equal(audit.items.filter(i=>i.action==='archived').length,1);
 for(let i=0;i<31;i++) await db.query("INSERT INTO contest_audit(contest_id,group_id,actor_id,action) VALUES($1,$2,$3,'badge_changed')",[cid,g,a]);
 const page=await contestHistory(db,a,cid);assert.equal(page.items.length,30);const page2=await contestHistory(db,a,cid,page.next);assert.ok(page2.items.length>0);assert.equal(page2.next,null);assert.ok(page2.items.every(x=>!page.items.some(y=>y.id===x.id)));
 const cancelled={...cmd,id:id(),start:tomorrow,end:addDays(day,3)};await act(a,cancelled);await act(a,{type:'competition.cancel',id:cancelled.id});await act(a,{type:'competition.archive',id:cancelled.id});const z=(await snap(a)).competitions.find(z=>z.id===cancelled.id);assert.equal(z.phase,'archived');assert.equal(z.cancelled,true);assert.equal(z.standings.length,0);
});
test('winner headlines respect shared goals, first-to-target ties and a cancelled race',()=>{
 const rows=[{id:'a',rank:1,value:16},{id:'b',rank:2,value:12},{id:'c',rank:2,value:12}];
 assert.deepEqual(winnersFor({challengeMode:'shared'},rows),[]);
 assert.deepEqual(winnersFor({challengeMode:'first',challengeResult:{winners:['b','c']}},rows).map(x=>x.id),['b','c']);
 assert.deepEqual(winnersFor({cancelled:true},rows),[]);assert.deepEqual(winnersFor({},rows).map(x=>x.id),['a']);
 assert.equal(contestPhase({scope:'inter',teams:[{accepted:true}],start:day,end:day},day),'pending');
});
