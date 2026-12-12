import {addDays,bounds,dateValue,isoDate,totals,validDate} from './analytics.ts';
import type {Metric,Training} from './types.ts';

export const recordDistances = [1000,5000,10000] as const;
export const forecastDistances = [5000,10000,21000,42000] as const;
export type HistoryPeriod = 'week' | 'month';

export function journal(rows:Training[], userId:string, today:string):Training[] {
  return rows.filter(r=>r.userId===userId && validDate(r.date) && r.date<=today && Number.isFinite(r.distanceM) && r.distanceM>0)
    .sort((a,b)=>b.date.localeCompare(a.date)||a.id.localeCompare(b.id));
}
function timed(r:Training){return r.durationSec!=null && Number.isFinite(r.durationSec) && r.durationSec>0;}
export function personalRecords(rows:Training[]){
  const records=recordDistances.map(m=>{
    let best:Training|undefined;
    for(const r of rows) if(r.distanceM===m && timed(r) && (!best || r.durationSec!<best.durationSec! || r.durationSec===best.durationSec&&r.date<best.date)) best=r;
    return {metres:m,run:best};
  });
  let longest:Training|undefined;const months=new Map<string,number>();
  for(const r of rows){
    if(!longest||r.distanceM>longest.distanceM||r.distanceM===longest.distanceM&&r.date<longest.date)longest=r;
    const month=r.date.slice(0,7);months.set(month,(months.get(month)??0)+r.distanceM);
  }
  const bestMonth=[...months.entries()].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]))[0];
  return {records,longest,bestMonth:bestMonth?{month:bestMonth[0],distance:bestMonth[1]}:null};
}
function sequence(days:string[],today:string,step:number){
  const dates=Array.from(new Set(days)).sort();let best=0,length=0,prev='';
  for(const day of dates){length=prev&&day===addDays(prev,step)?length+1:1;best=Math.max(best,length);prev=day;}
  return {current:prev===today||prev===addDays(today,-step)?length:0,best};
}
export function consistency(rows:Training[],today:string){
  const unique=[...new Set(rows.map(t=>t.date))],week=bounds('week',today).start;
  return {days:sequence(unique,today,1),weeks:sequence(unique.map(d=>bounds('week',d).start),week,7),active28:unique.filter(d=>d>=addDays(today,-27)&&d<=today).length};
}
export function forecastBases(rows:Training[]){return rows.filter(r=>timed(r)&&r.distanceM>=1000);}
export function riegel(distanceM:number,seconds:number,targetM:number):number|null {
  if(![distanceM,seconds,targetM].every(n=>Number.isFinite(n)&&n>0))return null;
  const result=seconds*Math.pow(targetM/distanceM,1.06);
  return Number.isFinite(result)?Math.max(1,Math.round(result)):null;
}
function previous(start:string,period:HistoryPeriod){
  if(period==='week')return addDays(start,-7);
  const d=dateValue(start);d.setUTCMonth(d.getUTCMonth()-1,1);return isoDate(d);
}
export function progressTrend(rows:Training[],today:string,period:HistoryPeriod,metric:Metric){
  let start=bounds(period,today).start;
  const spans:{start:string;end:string;value:number|null;count:number}[]=[];
  for(let i=0;i<(period==='week'?8:6);i++){
    const end=i===0?today:bounds(period,start).end;
    const stats=totals(rows.filter(r=>r.date>=start&&r.date<=end));
    spans.unshift({start,end,value:metric==='duration'&&!stats.timedRuns?null:stats[metric],count:stats.runs});start=previous(start,period);
  }
  const curr=spans.at(-1)!,prev=spans.at(-2)!;
  const elapsed=Math.round((dateValue(today).valueOf()-dateValue(curr.start).valueOf())/86400000);
  const prevEnd=[addDays(prev.start,elapsed),prev.end].sort()[0];
  const compare=totals(rows.filter(r=>r.date>=prev.start&&r.date<=prevEnd));
  const before=metric==='duration'&&!compare.timedRuns?null:compare[metric];
  return {spans,previousStart:prev.start,previousEnd:prevEnd,change:curr.value==null||before==null?null:curr.value-before};
}
