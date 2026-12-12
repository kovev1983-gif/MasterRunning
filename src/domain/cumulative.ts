import { tr } from './i18n.ts';
import {addDays,bounds,dateValue,DAY_MS,numberRu,valueLabel} from './analytics.ts';
import type {Competition,Standing,ContestMetric} from './types.ts';
export function chartValue(metric:ContestMetric,n:number|null){
  if(n===null)return '—';
  if(metric==='distance')return numberRu(n/1000,3)+tr(' км');
  if(metric==='duration'){const s=Math.round(n);if(s<60)return s+tr(' с');if(s%60)return valueLabel(metric,s)+' '+s%60+tr(' с')}
  return valueLabel(metric,n);
}
export function sampleDates(start:string,end:string,cap=31){
  if(start>end)return [];
  const elapsed=Math.round((+dateValue(end)-+dateValue(start))/DAY_MS),count=Math.min(elapsed+1,Math.max(2,cap));
  return Array.from({length:count},(_,i)=>addDays(start,count===1?0:Math.round(i*elapsed/(count-1))));
}
export function personalCumulative(days:{date:string;value:number}[],today:string){
  let sum=0;return days.map(d=>({date:d.date,daily:d.value,value:d.date>today?null:(sum+=d.value)}));
}
// Short competitions show every elapsed day. In longer ones the daily chart is paged by calendar month.
export function dailyWindow(start:string,end:string,month:string){
  if(end<start)return {dates:[] as string[],paged:false,month:end.slice(0,7)};
  const paged=(+dateValue(end)-+dateValue(start))/DAY_MS>=31,first=start.slice(0,7),last=end.slice(0,7);
  const selected=month>=first&&month<=last&&/^\d{4}-\d{2}$/.test(month)?month:last;
  const page=bounds('month',selected+'-01'),a=paged&&page.start>start?page.start:start,b=paged&&page.end<end?page.end:end;
  return {dates:sampleDates(a,b),paged,month:selected};
}
export function teamSeries(c:Competition,rows:Standing[],who:string){
  const seen=new Map<string,{id:string;name:string;own:boolean}>();
  for(const item of c.sharedDirectory?.options??[])seen.set(item.id,{id:item.id,name:item.label,own:false});
  for(const item of c.bucketOptions??[])seen.set(item.id,{id:item.id,name:item.name,own:false});
  for(const item of c.prestartTeams??[])seen.set(item.id,{...item});
  for(const r of [...rows].sort((a,b)=>a.name.localeCompare(b.name,'ru')||a.id.localeCompare(b.id)))seen.set(r.id,{id:r.id,name:r.name,own:r.memberIds.includes(who)});
  return [...seen.values()];
}
export function niceCeiling(value:number){
  if(!(value>0&&Number.isFinite(value)))return 0;
  const power=10**Math.floor(Math.log10(value)),mantissa=value/power,step=power*(mantissa<2?.2:mantissa<5?.5:1);
  return Math.max(value,Number((Math.ceil(value/step-1e-10)*step).toPrecision(12)));
}
