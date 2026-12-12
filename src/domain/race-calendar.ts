import { tr, locale, language } from './i18n.ts';
export type Race = {
 sourceIds?:string[];id:string; source:string; title:string; day:string; city:string; region:string; country:string; international:boolean;
 kind:'training'|'race'; endDate?:string|null; startTime?:string|null; endTime?:string|null; distances:number[];
 price:number|null; currency?:string|null; regStatus:'closed'|'open'|'unknown'; registrationUrl?:string|null; organizerUrl?:string|null;
 organizers?:string[]; sources?:{id:string;url:string}[]; url:string; checkedAt:string; series?:boolean;
};
export type CalendarFilters={world:boolean;kind:string;country:string;region:string;city:string;km:string;organizer:string;month:string;order:'date'|'organizer'};
export const unknownOrganizer='__unknown__';
export const unique=(values:string[])=>[...new Set(values.filter(Boolean))].sort((a,b)=>a.localeCompare(b,'ru'));
const norm=(s:string)=>s.trim().toLocaleLowerCase('ru').replaceAll('ё','е');
const orderByDate=(a:Race,b:Race)=>a.day.localeCompare(b.day)||a.title.localeCompare(b.title,'ru')||a.id.localeCompare(b.id);
export function calendarView(items:Race[],q:CalendarFilters,today:string){
 const geo=items.filter(r=>r.day>=today&&r.international===q.world&&(!q.kind||r.kind===q.kind));
 const country=geo.filter(r=>!q.country||r.country===q.country), region=country.filter(r=>!q.region||r.region===q.region);
 const pool=region.filter(r=>(!q.city||q.city===r.city)&&(!q.km||r.distances.includes(Number(q.km))));
 const orgMap=new Map<string,string>();for(const r of pool)for(const n of r.organizers??[])orgMap.set(norm(n),n);
 const scoped=pool.filter(r=>!q.organizer||(q.organizer===unknownOrganizer?!r.organizers?.length:r.organizers?.some(n=>norm(n)===q.organizer)));
 const counts=new Map<string,number>();for(const r of scoped){const m=r.day.slice(0,7);counts.set(m,(counts.get(m)??0)+1)}
 const months:string[]=[];const start=today.slice(0,7),last=geo.reduce((s,r)=>s>r.day.slice(0,7)?s:r.day.slice(0,7),start);
 const y=+start.slice(0,4),m=+start.slice(5,7)-1,end=new Date(Date.UTC(y,m+11,1)).toISOString().slice(0,7),stop=[end,last,q.month].sort().at(-1)!;
 for(let i=0;i<120;i++){const month=new Date(Date.UTC(y,m+i,1)).toISOString().slice(0,7);if(month>stop)break;months.push(month)}
 // Also show any genuinely published distant edition without rendering years of empty tiles.
 for(const month of [...counts.keys(),q.month].filter(Boolean).sort())if(month>months[months.length-1])months.push(month);
 const sorted=scoped.filter(r=>!q.month||r.day.slice(0,7)===q.month).sort((a,b)=>{if(q.order==='organizer'){const x=a.organizers?.[0],y=b.organizers?.[0];if(x&&!y)return -1;if(!x&&y)return 1;const cmp=x&&y?x.localeCompare(y,'ru',{sensitivity:'base'}):0;if(cmp)return cmp}return orderByDate(a,b)});
 return {sorted,total:scoped.length,counts,months,regions:unique(country.map(r=>r.region)),countries:unique(geo.map(r=>r.country)),cities:unique(region.map(r=>r.city)),distances:[...new Set(region.flatMap(r=>r.distances))].sort((a,b)=>a-b),orgs:[...orgMap].sort((a,b)=>a[1].localeCompare(b[1],'ru')),unknown:pool.some(r=>!r.organizers?.length)};
}
export function countLabel(n:number,kind:string){if(language==='en')return n+' '+(kind==='training'?'workout':'race')+(n===1?'':'s');const forms=kind==='training'?[tr('тренировка'),tr('тренировки'),tr('тренировок')]:[tr('забег'),tr('забега'),tr('забегов')];const t=n%100,u=n%10;return n+' '+forms[t>=11&&t<=14?2:u===1?0:u>=2&&u<=4?1:2]}
export function monthLabel(month:string){const [y,m]=month.split('-').map(Number),name=new Intl.DateTimeFormat(locale,{timeZone:'UTC',month:'long'}).format(new Date(Date.UTC(y,m-1,1)));return name[0].toUpperCase()+name.slice(1)}
