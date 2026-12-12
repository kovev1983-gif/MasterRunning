import { tr } from './i18n.ts';
import {eventClock} from './event-time.ts';
import {addDays, dateValue, displayDate, isoDate, validDate} from './analytics.ts';
import {planDays,plans,type PlanKey} from './run-tools.ts';
import type {AppState} from './types.ts';
import type {Race} from './race-calendar.ts';

export type Kind='personal'|'competition'|'group';
export const kindNames:Record<Kind,string>={get personal() { return tr('Личные пробежки'); },get competition() { return tr('Соревнования'); },get group() { return tr('Групповые забеги'); }};
export type PersonalPlan={id:string;date:string;time:string|null;title:string;distanceM:number|null;trainingId:string|null;version:number};
export type SavedStart=Race&{savedId:string;chosenDay:string|null;chosenM:number|null;unconfirmed:boolean};
export type MonthExtras={personal:PersonalPlan[];plan:{template:PlanKey;start:string;done:number[]}|null;races:SavedStart[]};
export const emptyExtras:MonthExtras={personal:[],plan:null,races:[]};
type Origin='training'|'personal'|'event'|'contest'|'race'|'template';
export type Item={id:string;origin:Origin;kind:Kind;date:string;title:string;status:string;context?:string;actualM?:number;planM?:number;trainings?:string[];available?:boolean};
export type CalendarDay={date:string;items:Item[];actualM:number;planM:number};

export function monthDates(month:string) {
 const first=month+'-01',start=dateValue(first),end=isoDate(new Date(Date.UTC(start.getUTCFullYear(),start.getUTCMonth()+1,0)));
 const days=Array.from({length:Number(end.slice(8))},(_,i)=>addDays(first,i));
 return {first,end,days,offset:(start.getUTCDay()+6)%7};
}
export function nearbyMonth(month:string,delta:number){
 const d=dateValue(month+'-01');d.setUTCMonth(d.getUTCMonth()+delta);
 return isoDate(d).slice(0,7);
}
export function selectedInMonth(month:string,from:string,today:string) {
 return today.startsWith(month+'-')?today:month+'-'+String(Math.min(Number(from.slice(8)),Number(monthDates(month).end.slice(8)))).padStart(2,'0');
}
const known=(n:number|null|undefined)=>Number.isFinite(n)&&n!>0?n!:undefined;
const shortDay=(d:string)=>displayDate(d,{day:'numeric',month:'short'});
export function monthCalendar(state:Pick<AppState,'trainings'|'events'|'groups'|'competitions'>,who:string,month:string,extras:MonthExtras=emptyExtras,opts:{kinds?:Kind[];available?:boolean}={}) {
 const {days,first,end}=monthDates(month),byDate=new Map<string,CalendarDay>(days.map(date=>[date,{date,items:[],actualM:0,planM:0}]));
 const own=state.trainings.filter(t=>t.userId===who&&t.date>=first&&t.date<=end&&known(t.distanceM)),used=new Set<string>();
 const groups=new Set(state.groups.filter(g=>g.memberIds.includes(who)).map(g=>g.id));
 const included=new Set(opts.kinds??Object.keys(kindNames)),put=(r:Item)=>{const d=byDate.get(r.date);if(!d||!included.has(r.kind))return;d.items.push(r);d.actualM+=r.actualM??0;d.planM+=r.planM??0};
 const span=(a:string,b:string,fn:(d:string)=>void)=>{if(!validDate(a)||!validDate(b))return;for(const d of days)if(d>=a&&d<=b)fn(d)};
 for(const e of state.events){
   const local=eventClock(e);if(!byDate.has(local.date))continue;
   const organizer=e.authorId===who,joined=e.participantIds.includes(who),invited=e.invitee===who&&e.reply==='pending';
   const available=!organizer&&!joined&&!invited;
   if(available&&(!opts.available||!groups.has(e.groupId)||e.invitee||e.status==='finished'))continue;
   const logs=own.filter(t=>t.eventId===e.id&&t.date===e.date);
   logs.forEach(t=>used.add(t.id));
   put({origin:'event',kind:'group',id:e.id,date:local.date,title:e.title,
     status:organizer?tr('Организую'):joined?tr('Участвую'):invited?tr('Приглашение'):tr('Можно вступить'),
     context:[local.clock,e.groupName??state.groups.find(g=>g.id===e.groupId)?.name,e.status==='finished'?tr('Забег завершён'):'',e.location].filter(Boolean).join(' · '),
     actualM:known(logs.reduce((a,t)=>a+t.distanceM,0)),planM:joined||organizer?known(Math.round(e.distanceKm*1000)):undefined,
     trainings:logs.map(t=>t.id),available:available||invited});
 }
 for(const p of extras.personal){
   const log=own.find(t=>t.id===p.trainingId&&t.date===p.date),already=!!log&&used.has(log.id);
   if(log)used.add(log.id);
   put({origin:'personal',kind:'personal',id:p.id,date:p.date,title:p.title,status:log?tr('Выполнено'):tr('Запланировано'),
     context:p.time?p.time+tr(' МСК'):undefined,planM:already?undefined:known(p.distanceM),actualM:already?undefined:known(log?.distanceM),trainings:log?[log.id]:[]});
 }
 for(const t of own)if(!used.has(t.id))put({origin:'training',kind:'personal',id:t.id,date:t.date,title:t.note||tr('Личная пробежка'),status:tr('Пробежал'),context:t.importVendor||undefined,actualM:t.distanceM,trainings:[t.id]});
 if(extras.plan){const p=extras.plan;for(const s of planDays(p.template,p.start))put({origin:'template',kind:'personal',id:String(s.index),date:s.date,title:s.title,status:p.done.includes(s.index)?tr('Отмечено в плане'):tr('По плану'),context:plans[p.template].name,planM:known(s.distanceM)})}
 for(const c of state.competitions) {
   const enrolled=c.enrolled??Object.values(c.memberSnapshots).some(ids=>ids.includes(who));
   if(!enrolled||c.cancelled||c.phase==='cancelled')continue;
   span(c.start,c.end,date=>put({origin:'contest',kind:'competition',id:c.id,date,title:c.title,status:date===c.start&&date===c.end?tr('Участвую'):date===c.start?tr('Старт'):date===c.end?tr('Финиш'):tr('Участвую'),
     context:[shortDay(c.start)+' – '+shortDay(c.end),c.groupName,c.archived?tr('В архиве'):c.phase==='pending'?tr('Ожидаем команды'):''].filter(Boolean).join(' · ')}));
 }
 for(const r of extras.races){
   const last=r.endDate||r.day,dist=r.chosenM??(r.distances.length===1?r.distances[0]:undefined);
   const planDay=r.chosenDay||(last===r.day?r.day:null);
   span(r.day,last,date=>{if(r.chosenDay&&r.chosenDay!==date)return;put({origin:'race',kind:r.kind==='training'?'personal':'competition',id:r.savedId,date,title:r.title,
     status:r.unconfirmed?tr('Уточни дату'):tr('Старт отмечен'),context:[r.startTime,r.city].filter(Boolean).join(' · '),planM:planDay===date?known(dist):undefined})});
 }
 for(const d of byDate.values())d.items.sort((a,b)=>Number(!!b.actualM)-Number(!!a.actualM)||Number(!!a.available)-Number(!!b.available)||a.title.localeCompare(b.title,'ru'));
 return byDate;
}
