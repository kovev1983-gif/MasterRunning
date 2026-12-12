import test from 'node:test';
import assert from 'node:assert/strict';
import {monthDates,nearbyMonth,selectedInMonth,monthCalendar,emptyExtras} from './personal-calendar.ts';
import type {AppState,Competition,Group,RunEvent,Training} from './types.ts';
import type {MonthExtras,PersonalPlan,SavedStart} from './personal-calendar.ts';
const empty={groups:[],competitions:[],trainings:[],events:[]},date='2026-12-06',get=(s:Partial<AppState>={},x:Partial<MonthExtras>={},opts={})=>monthCalendar({...empty,...s},'me','2026-12',{...emptyExtras,...x},opts).get(date)!;
const run=(id:string,m:number,change:Partial<Training>={}):Training=>({id,userId:'me',date,distanceM:m,durationSec:null,note:'',source:'manual',...change});
const event=(id:string,change:Partial<RunEvent>={}):RunEvent=>({id,groupId:'g',title:id,date,time:'10:00',location:'Парк',distanceKm:5,participantIds:['me'],code:'group',status:'upcoming',...change});
const plan=(id:string,change:Partial<PersonalPlan>={}):PersonalPlan=>({id,date,time:null,distanceM:3000,trainingId:null,version:1,title:'Темповая',...change});
const group={id:'g',memberIds:['me']} as Group;
const contest={id:'c',groupName:'Бег',title:'Зимняя серия',start:'2026-11-29',end:'2027-01-02',target:100000,memberSnapshots:{g:['me']}} as unknown as Competition;
const race={id:'r',savedId:'r',day:date,title:'Парк',distances:[5000,10000],kind:'race',chosenM:null,chosenDay:null,unconfirmed:false} as SavedStart;
test('one monthly page is Monday-first, leap-year aware, and months cross years in both directions',()=>{
 assert.equal(monthDates('2026-12').offset,1);assert.equal(monthDates('2026-08').offset,5);assert.equal(monthDates('2024-02').days.length,29);assert.equal(monthDates('2025-02').days.length,28);
 assert.equal(nearbyMonth('2026-12',1),'2027-01');assert.equal(nearbyMonth('2027-01',-1),'2026-12');
 assert.equal(selectedInMonth('2024-02','2024-01-31',date),'2024-02-29');assert.equal(selectedInMonth('2026-12','2027-01-30',date),date);
});
test('only own logged distances count once, with group results attached to the correct event and personal plans only by explicit link',()=>{
 const s={groups:[group],events:[event('park')],trainings:[run('watch',5210,{eventId:'park'}),run('warm',350),run('pm',2950),run('foreign',9000,{userId:'peer'}),run('other',9912,{date:'2026-11-06'})]};
 const x={personal:[plan('p',{trainingId:'pm'})]},d=get(s,x);
 assert.equal(d.actualM,8510);assert.equal(d.planM,8000);assert.equal(d.items.length,3);assert.equal(d.items.find(i=>i.origin==='event')?.actualM,5210);
 assert.equal(get(s,x,{kinds:['group']}).actualM,5210);assert.equal(get(s,x,{kinds:['personal']}).actualM,3300);
 assert.equal(get(s,{personal:[plan('unlinked')]}).items.length,4);assert.equal(get({trainings:[]},x).actualM,0);
});
test('competition ranges are clipped to this month, without multiplying a team target by the number of days',()=>{
 const map=monthCalendar({...empty,competitions:[contest,{...contest,id:'no',enrolled:false},{...contest,id:'off',cancelled:true}]},'me','2026-12');
 assert.equal(map.size,31);for(const d of map.values()){assert.equal(d.items.length,1);assert.equal(d.items[0].id,'c');assert.equal(d.planM,0);assert.equal(d.actualM,0)}
});
test('joined and organized group runs, pending invites and optionally available runs stay distinct',()=>{
 const s={groups:[group],events:[event('joined'),event('host',{authorId:'me'}),event('open',{participantIds:[]}),event('other-team',{participantIds:[],groupId:'others'}),event('invite',{participantIds:[],invitee:'me',reply:'pending'}),event('declined',{participantIds:[],invitee:'me',reply:'declined'}),event('private',{participantIds:[],invitee:'other'})]};
 const d=get(s);assert.deepEqual(d.items.map(i=>i.status).sort(),['Участвую','Организую','Приглашение'].sort());assert.equal(d.planM,10000);assert.equal(d.actualM,0);
 const a=get(s,{},{available:true});assert.equal(a.items.length,4);assert.equal(a.planM,10000);assert.equal(a.items.find(i=>i.id==='open')?.status,'Можно вступить');
});
test('external starts use the chosen distance and day, without adding alternative distances or registration as actual kilometres',()=>{
 assert.equal(get({},{races:[race]}).planM,0);assert.equal(get({},{races:[{...race,distances:[5000]}]}).planM,5000);
 assert.equal(get({},{races:[{...race,chosenDay:date,chosenM:10000}]}).planM,10000);
 const multi={...race,endDate:'2026-12-07',distances:[5000]};assert.equal(get({},{races:[multi]}).planM,0);
 const days=monthCalendar(empty,'me','2026-12',{...emptyExtras,races:[{...multi,chosenDay:'2026-12-07',chosenM:5000}]});
 assert.equal(days.get(date)?.items.length,0);assert.equal(days.get('2026-12-07')?.planM,5000);assert.equal(days.get('2026-12-07')?.actualM,0);
});
test('a time-only session has no invented kilometres and completion alone does not create a journal result',()=>{
 assert.equal(get({},{plan:{template:'five',start:date,done:[0]}}).planM,0);
 const d=get({},{plan:{template:'ten',start:date,done:[0]}});assert.equal(d.planM,3000);assert.equal(d.actualM,0);assert.equal(d.items[0].status,'Отмечено в плане');
});
