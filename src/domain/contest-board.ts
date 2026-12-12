import { tr } from './i18n.ts';
import type {Competition,Standing,ContestMetric,Training} from './types.ts';
import {valueLabel,numberRu,aggregate} from './analytics.ts';
import {sampleDates} from './cumulative.ts';

export const isTeamRace=(c:Competition)=>c.basis==='team'||c.scope==='inter';
export function marginLabel(metric:ContestMetric,n:number){
  if(metric==='participation')return numberRu(n,1)+tr(' п.п.');
  if(metric==='pace')return numberRu(n,1)+tr(' с/км');
  if(metric==='duration'&&n<60)return numberRu(n,1)+tr(' с');
  if(metric==='distance'&&n<1000)return numberRu(n,1)+tr(' м');
  return valueLabel(metric,n);
}
export function raceComparison(rows:Standing[],metric:ContestMetric,who:string){
  const valid=rows.filter(r=>r.value!=null).slice().sort((a,b)=>a.rank-b.rank);
  const own=rows.find(x=>x.memberIds.includes(who)),first=valid[0];
  if(!first||!valid.some(r=>(r.active??Number((r.value??0)>0))>0)||!(first.value!>0))return {own,leaders:[],headline:tr('Ждём первую зачётную тренировку'),personal:''};
  const leaders=valid.filter(r=>r.rank===first.rank),second=valid.find(r=>r.rank>first.rank);
  const delta=(r:Standing)=>marginLabel(metric,Math.abs(first.value!-r.value!));
  const headline=leaders.length>1?tr('Делят первое место · ')+leaders.map(r=>r.name).join(tr(' и ')):first.name+(second?tr(' впереди на ')+delta(second):tr(' лидирует'));
  const personal=!own?'':own.value==null?tr('У твоей команды пока нет результата'):own.rank===first.rank?(leaders.length>1?tr('Твоя команда делит первое место'):tr('Твоя команда лидирует')):tr('До лидера · ')+delta(own);
  return {own,leaders,headline,personal};
}
export type TeamPoint={day:string;values:Record<string,number|null>};
export type TeamAnalytics={canFollow:boolean;following:boolean;finalOnly?:boolean;own:{runs:number;distance:number;duration:number;timedDistance:number}|null;trend:TeamPoint[];daily?:TeamPoint[]};
export function demoTeamAnalytics(c:Competition,rows:Standing[],trainings:Training[],today:string):TeamAnalytics{
  const finish=c.end<today?c.end:today,runs=trainings.filter(t=>t.date>=c.start&&t.date<=finish);
  function point(day:string,oneDay:boolean){const slice=runs.filter(t=>oneDay?t.date===day:t.date<=day);return {day,values:Object.fromEntries(rows.map(r=>[r.id,aggregate(slice,c.metric,c.aggregation,r.memberIds)]))}}
  return {canFollow:false,following:false,own:null,trend:sampleDates(c.start,finish).map(d=>point(d,false)),daily:[...new Set(runs.map(t=>t.date))].sort().map(d=>point(d,true))};
}
export type MemberWeight={name:string;mine:boolean;weight:number;value:number|null};
export type Contributions={access:boolean;finalOnly?:boolean;rows:MemberWeight[]};
export function rankContributors(rows:MemberWeight[]){
  const sorted=rows.filter(v=>v.weight>0).slice().sort((a,b)=>b.weight-a.weight||a.name.localeCompare(b.name,'ru'));
  const sum=sorted.reduce((s,v)=>s+v.weight,0);let rank=0;
  return sorted.map((v,i)=>{if(!i||v.weight!==sorted[i-1].weight)rank=i+1;return {...v,rank,share:100*v.weight/sum}});
}
