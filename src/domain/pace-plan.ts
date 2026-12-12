export interface PaceTarget {distanceM:number;seconds:number}
export function validPace(t:PaceTarget):boolean{
  return Number.isInteger(t.distanceM)&&t.distanceM>=1&&t.distanceM<=1_000_000&&Number.isInteger(t.seconds)&&t.seconds>=1&&t.seconds<=172_800;
}
export function checkpoint(t:PaceTarget,metres:number){
  return Math.round(Math.max(0,Math.min(t.distanceM,metres))*t.seconds/t.distanceM);
}
export function splits(t:PaceTarget){
  if(!validPace(t))return [];
  let prev=0;
  return Array.from({length:Math.ceil(t.distanceM/1000)},(_,i)=>{
    const metres=Math.min((i+1)*1000,t.distanceM),at=checkpoint(t,metres),lap=at-prev;
    prev=at;return {metres,at,lap,length:metres-i*1000};
  });
}
export function paceStatus(t:PaceTarget,m:number,elapsed:number,finishAt?:number){
  const finished=m>=t.distanceM,seconds=Math.max(0,Math.round(finished&&finishAt!=null?finishAt:elapsed));
  const delta=seconds-checkpoint(t,m);
  return {finished,seconds,delta,side:Math.abs(delta)<=3?'level' as const:delta>0?'behind' as const:'ahead' as const};
}
export function finishCrossing(t:PaceTarget,previousM:number,nextM:number,previousSec:number,nextSec:number){
  if(previousM>=t.distanceM||nextM<t.distanceM||nextM<=previousM)return undefined;
  return Math.round(previousSec+(nextSec-previousSec)*(t.distanceM-previousM)/(nextM-previousM));
}
export type Cue = 'finish'|'half'|'kilometre'|'delta';
export type CueState={km:number;half:boolean;finished:boolean;lastAt:number;band:number};
export function freshCues():CueState{return {km:0,half:false,finished:false,lastAt:0,band:0};}
export function nextCue(t:PaceTarget,distance:number,elapsed:number,old:CueState){
  const {delta}=paceStatus(t,distance,elapsed),km=Math.floor(distance/1000),half=distance>=t.distanceM/2,finished=distance>=t.distanceM,band=delta>=15?1:delta<=-15?-1:0;
  let kind:Cue|null=null;
  if(!old.finished&&finished)kind='finish';
  else if(!old.finished&&half&&!old.half)kind='half';
  else if(!old.finished&&km>old.km)kind='kilometre';
  else if(!old.finished&&distance>=100&&elapsed-old.lastAt>=120&&band!==0&&band!==old.band)kind='delta';
  const next={km:Math.max(old.km,km),half:old.half||half,finished:old.finished||finished,lastAt:kind?elapsed:old.lastAt,band:kind?band:old.band};
  return {kind,next};
}
