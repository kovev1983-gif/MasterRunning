import {useState,useEffect} from 'react';
import {api,connectionMessage} from './account';
import {useApp} from './store';
import type {Race} from './domain/race-calendar';
export type MarkedRace=Race&{savedId:string;unconfirmed?:boolean};
export function useCalendarParticipation(){const {account}=useApp(),owner=account?.snapshot.viewer.id,[rows,S]=useState<MarkedRace[]>([]),[error,E]=useState(''),[busy,B]=useState(false);
 useEffect(()=>{let live=true,seq=0;S([]);E('');if(!owner)return;const read=()=>{const n=++seq;api<MarkedRace[]>('running-tools/calendar').then(r=>{if(live&&n===seq){S(r);E('')}}).catch(e=>{if(live&&n===seq)E(connectionMessage(e))})};read();window.addEventListener('calendar-participation',read);window.addEventListener('focus',read);return()=>{live=false;window.removeEventListener('calendar-participation',read);window.removeEventListener('focus',read)}},[owner]);
 const find=(r:Race)=>rows.find(x=>x.id===r.id||x.savedId===r.id||x.sourceIds?.some(id=>r.sourceIds?.includes(id)));
 async function toggle(r:Race){B(true);E('');try{const old=find(r);await api('running-tools/calendar',{id:old?.savedId??r.id,action:old?'remove':'add'});S(await api<MarkedRace[]>('running-tools/calendar'));window.dispatchEvent(new Event('calendar-participation'))}catch(e){E(connectionMessage(e))}finally{B(false)}}
 return {rows,error,busy,find,toggle,available:!!owner}
}
