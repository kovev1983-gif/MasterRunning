import { tr } from './domain/i18n.ts';
import {createContext,useContext,useEffect,useMemo,useState} from 'react';
import {api} from './account';
import {SELF_ID,todayInMoscow} from './domain/analytics';
import type {Training} from './domain/types';

export type PrivateStravaRun={id:string;trainingId:string|null;start:number;distanceM:number;durationSec:number|null;hasRoute:boolean;matched:boolean};
type PersonalStrava={runs:PrivateStravaRun[];boardRuns:Training[]};
export const PrivateStravaContext=createContext<PersonalStrava>({runs:[],boardRuns:[]});
export const useCachedStrava=()=>useContext(PrivateStravaContext);
export function openPrivateWorkout(t:Training,map:()=>void){
  const id=t.stravaRoute;if(!id||!/^\d{1,19}$/.test(id))return;
  if(t.hasRoute){sessionStorage.setItem('virgin42.view-route',JSON.stringify({key:'s-'+id,date:t.date}));map()}
  else window.open('https://www.strava.com/activities/'+id,'_blank','noopener,noreferrer');
}
export function usePrivateStravaRuns(owner?:string) {
  const [data,set]=useState<{owner:string;runs:PrivateStravaRun[]}>();
  useEffect(()=>{
    if(!owner)return;
    let live=true,serial=0;
    const load=()=>{if(document.hidden)return;const n=++serial;
      api<PrivateStravaRun[]>('private-runs').then(runs=>{if(live&&serial===n)set({owner,runs})})
        .catch(()=>{if(live&&serial===n)set(undefined)})};
    load();const timer=window.setInterval(load,60000);
    document.addEventListener('visibilitychange',load);window.addEventListener('virgin42-strava-change',load);
    return ()=>{live=false;clearInterval(timer);document.removeEventListener('visibilitychange',load);window.removeEventListener('virgin42-strava-change',load)};
  },[owner]);
  return useMemo(()=>{const runs=data&&data.owner===owner?data.runs:[];
    const boardRuns:Training[]=runs.filter(r=>!r.matched&&!r.trainingId).map(r=>({id:'s-'+r.id,userId:SELF_ID,date:todayInMoscow(new Date(r.start*1000)),distanceM:r.distanceM,durationSec:r.durationSec,note:tr('Пробежка из Strava'),source:'import',importVendor:'strava',stravaRoute:r.id,hasRoute:r.hasRoute}));
    return {runs,boardRuns};
  },[data,owner]);
}
