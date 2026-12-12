import type {RunEvent} from './types.ts';
export function homeRuns(events:RunEvent[],me:string,groups:string[],today:string,scope:'mine'|'group'){
 const clubs=new Set(groups),up=(e:RunEvent)=>e.status==='upcoming'&&(!!e.onlineMinutes||e.date>=today);
 return events.filter(e=>scope==='mine'?(e.authorId===me||e.participantIds.includes(me)||(e.invitee===me&&e.reply!=='declined')):!!e.groupId&&clubs.has(e.groupId)&&!e.invitee)
 .sort((a,b)=>Number(up(b))-Number(up(a))||(up(a)?1:-1)*(a.date.localeCompare(b.date)||a.time.localeCompare(b.time))||a.id.localeCompare(b.id));
}
