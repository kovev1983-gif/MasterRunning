import {addDays,bounds,dateValue,DAY_MS,displayDate,inRange,totals} from './analytics.ts';
import type {Training} from './types.ts';

export type DistancePeriod = 'week' | 'month';
export function shiftDistancePeriod(period:DistancePeriod, anchor:string, direction:-1|1) {
  const range=bounds(period,anchor);
  return direction===-1?addDays(range.start,-1):addDays(range.end,1);
}

export function distancePeriod(period:DistancePeriod,anchor:string,today:string,own:Training[]) {
  const range=bounds(period,anchor),last=bounds(period,addDays(range.start,-1));
  const isCurrent=today>=range.start&&today<=range.end;
  const elapsed=Math.round((+dateValue(today)-+dateValue(range.start))/DAY_MS);
  const match=isCurrent?addDays(last.start,elapsed):last.end;
  const previousEnd=match<last.end?match:last.end;
  const current=totals(inRange(own,range.start,range.end<today?range.end:today));
  const previous=totals(inRange(own,last.start,previousEnd));
  const length=period==='week'?7:dateValue(range.end).getUTCDate();
  const amounts=new Map<string,number>();
  for(const t of own) if(t.date<=today&&t.distanceM>0)amounts.set(t.date,(amounts.get(t.date)??0)+t.distanceM);
  const days=Array.from({length},(_,i)=>{const date=addDays(range.start,i);return {date,value:amounts.get(date)??0}});
  const stamp=(d:string,year:boolean)=>displayDate(d,{day:'numeric',month:'short',...(year?{year:'numeric' as const}:{})});
  const label=period==='month'?displayDate(range.start,{month:'long',year:'numeric'}):
    stamp(range.start,range.start.slice(0,4)!==range.end.slice(0,4))+' – '+stamp(range.end,range.end.slice(0,4)!==today.slice(0,4)||range.start.slice(0,4)!==range.end.slice(0,4));
  return {range,current,days,label,isCurrent,previousDates:last.start===previousEnd?stamp(last.start,false):stamp(last.start,false)+' – '+stamp(previousEnd,false),
    trend:range.start<=today&&previous.distance>0?100*(current.distance-previous.distance)/previous.distance:null};
}
