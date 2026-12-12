import { tr } from './domain/i18n.ts';
import {useEffect,useRef,useState} from 'react';
import {Search} from 'lucide-react';
import {api,connectionMessage} from './account';
import type {GeoPoint} from './domain/types';
export type StartPlace={label:string;point:GeoPoint};

export function StartAddress({onChoose,near}:{onChoose:(p:StartPlace)=>void;near?:()=>GeoPoint|undefined}){
  const [q,Q]=useState(''),[rows,R]=useState<StartPlace[]>([]),[status,S]=useState(''),[pending,B]=useState(false),counter=useRef(0);
  useEffect(()=>()=>{counter.current++},[]);
  async function search(){
    const text=q.trim();if(text.length<2)return;const n=++counter.current;B(true);R([]);S(tr('Ищем…'));
    try {const point=near?.(),params=new URLSearchParams({q:text});if(point){params.set('lat',point.lat.toFixed(2));params.set('lon',point.lon.toFixed(2))}const v=await api<StartPlace[]>('map-places?'+params);if(n!==counter.current)return;R(v);S(v.length?'':tr('Адрес не найден. Добавь город или поставь точку на карте.'))}
    catch(e){if(n===counter.current)S(connectionMessage(e))}
    finally{if(n===counter.current)B(false)}
  }
  return <div className="start-address" role="search" aria-label={tr('Поиск места старта')}><div><input aria-label={tr('Адрес или название места')} type="search" maxLength={140} placeholder={tr('Адрес или название парка')} value={q} onChange={e=>{counter.current++;Q(e.target.value);R([]);B(false);S('')}} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();if(!pending)void search()}}}/><button type="button" className="atlas-square" aria-label={tr('Найти адрес')} disabled={pending||q.trim().length<2} onClick={()=>void search()}><Search size={18}/></button></div>
    {!!rows.length&&<ul aria-label={tr('Найденные места')}>{rows.map((r,i)=><li key={i}><button type="button" onClick={()=>{onChoose(r);R([]);Q('');S('')}}>{r.label}</button></li>)}</ul>}
    {status&&<small role="status">{status}</small>}<small className="start-credit"><a href="/sources.html" target="_blank" rel="noopener noreferrer">© OpenStreetMap</a></small>
  </div>;
}
