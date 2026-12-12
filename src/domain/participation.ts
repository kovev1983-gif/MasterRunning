import type {AppState,Competition,RunEvent} from './types.ts';
import type {Race} from './race-calendar.ts';
import {contestPhase} from './contest-lifecycle.ts';
export type BoardItem={key:string;date:string;phase:ReturnType<typeof contestPhase>;type:'contest';contest:Competition}|{key:string;date:string;type:'event';event:RunEvent}|{key:string;date:string;type:'calendar';race:Race&{unconfirmed?:boolean}};
export function participations(state:Pick<AppState,'competitions'|'events'>,who:string,today:string,calendar:(Race&{unconfirmed?:boolean})[]=[]):BoardItem[]{
 const items:BoardItem[]=[];
 for(const c of state.competitions){const phase=contestPhase(c,today),enrolled=c.enrolled??Object.values(c.memberSnapshots).some(ids=>ids.includes(who));if(!enrolled||['cancelled','archived','finished'].includes(phase))continue;items.push({key:'c-'+c.id,type:'contest',date:phase==='active'?c.end:c.start,phase,contest:c})}
 for(const event of state.events){if(event.status==='finished'||event.date<today||!event.participantIds.includes(who))continue;items.push({key:'e-'+event.id,type:'event',date:event.date,event})}
 for(const race of calendar)if((race.endDate||race.day)>=today)items.push({key:'r-'+race.id,type:'calendar',date:race.day,race});
 const live=(x:BoardItem)=>x.type==='contest'&&x.phase==='active';return items.sort((a,b)=>Number(live(b))-Number(live(a))||a.date.localeCompare(b.date)||a.key.localeCompare(b.key))
}
