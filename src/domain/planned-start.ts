import { tr, locale } from './i18n.ts';
import type {RunEvent} from './types.ts';
export function hostOf(e:RunEvent){return e.organizer??{name:e.roster?.find(p=>p.id===e.authorId)?.name||tr('Организатор'),photo:undefined}}
export function paceInput(seconds?:number|null){return seconds?Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0'):''}
export function readPace(raw:string):number|null{
 const s=raw.trim();if(!s)return null;
 const parts=/^(\d{1,3}):([0-5]\d)$/.exec(s);
 if(!parts||Number(parts[1])*60+Number(parts[2])===0)throw Error(tr('Укажи темп в формате мин:сек, например 5:45'));
 return Number(parts[1])*60+Number(parts[2]);
}
export function startDateLabel(date:string,year:number){
 const d=new Date(date+'T12:00:00Z');return d.toLocaleDateString(locale,{timeZone:'UTC',day:'numeric',month:'short',...(d.getUTCFullYear()!==year?{year:'2-digit' as const}:{})}).replace(/\s*г\.$/,'').replace(/\./g,'').trim();
}
