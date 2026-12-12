import { tr } from './domain/i18n.ts';
import {useCallback,useEffect,useRef,useState} from 'react';
import {api} from './account';
import type {GeoPoint} from './domain/types';
import type {StartPlace} from './StartAddress';

export function useStartPlace(initial?:StartPlace){
 const [place,update]=useState<StartPlace|undefined>(initial),[request,search]=useState<GeoPoint|undefined>(initial&&!initial.label?initial.point:undefined),[hint,H]=useState('');
 const generation=useRef(0);
 useEffect(()=>{
  if(!request)return;const token=++generation.current;H(tr('Ищем ближайший адрес…'));
  const timer=window.setTimeout(async()=>{try{
   const result=await api<{label:string}|null>('map-places/reverse',request);
   if(token!==generation.current)return;update({point:request,label:result?.label??''});H(result?'':tr('Адрес рядом не найден. Можно указать место вручную.'));
  }catch{if(token===generation.current)H(tr('Не удалось определить адрес. Точка сохранена.'))}},90);
  return()=>{clearTimeout(timer);generation.current++};
 },[request]);
 const choose=useCallback((p?:StartPlace)=>{generation.current++;search(p&&!p.label?p.point:undefined);update(p);H(p&&!p.label?tr('Ищем ближайший адрес…'):'')},[]);
 const pick=useCallback((point:GeoPoint)=>choose({point,label:''}),[choose]);
 return {place,choose,pick,hint};
}
