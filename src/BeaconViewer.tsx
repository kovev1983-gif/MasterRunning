import { tr } from './domain/i18n.ts';
import {useEffect,useRef,useState} from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {addBase} from './map-base';
import {api} from './account';
type Update={lat?:number;lon?:number;accuracy?:number;seen:string;expires:string};
export default function BeaconViewer(){const [key]=useState(()=>location.hash.slice(1)),[r,S]=useState<Update|null>(null),[msg,E]=useState(tr('Запрашиваем позицию…')),[time,T]=useState(Date.now()),node=useRef<HTMLDivElement>(null),map=useRef<L.Map|null>(null);
 useEffect(()=>{if(!/^[\w-]{43}$/.test(key)){E(tr('Ссылка недействительна'));return}let live=true,busy=false;const get=async()=>{if(busy||document.hidden)return;busy=true;try{const v=await api<Update>('live-position',{token:key});if(live){S(v);E(v.lat==null?tr('Свежей позиции пока нет'):'')}}catch{if(live){S(null);E(tr('Трансляция завершена или связь недоступна'))}}finally{busy=false}};void get();const timer=setInterval(()=>void get(),10000),clock=setInterval(()=>T(Date.now()),1000);document.addEventListener('visibilitychange',get);return()=>{live=false;clearInterval(timer);clearInterval(clock);document.removeEventListener('visibilitychange',get)}},[key]);
 const fresh=!!r&&r.lat!=null&&r.lon!=null&&Date.parse(r.seen)+180000>time&&Date.parse(r.expires)>time;
 useEffect(()=>{if(!fresh||!node.current)return;const m=L.map(node.current).setView([r!.lat!,r!.lon!],15);m.attributionControl.setPrefix(false);addBase(m,'local',true);map.current=m;return()=>{m.remove();map.current=null}},[fresh]);
 useEffect(()=>{const m=map.current;if(!m||!fresh)return;const p:[number,number]=[r!.lat!,r!.lon!],g=L.layerGroup([L.circle(p,{radius:r!.accuracy??0,color:'#4255bc',weight:1}),L.circleMarker(p,{radius:7,color:'white',fillColor:'#374fc8',fillOpacity:1})]).addTo(m);m.panTo(p);return()=>{g.remove()}},[r,fresh]);
 return <main className="live-view"><header><img src="./favicon.svg" alt="" width="34" height="34"/><h1>{tr('Геопозиция бегуна')}</h1></header>{fresh?<><p role="status">{tr('Обновлено в ')}{new Date(r!.seen).toLocaleTimeString('ru')}{tr(' · точность около ')}{Math.ceil(r!.accuracy??0)}{tr(' м')}</p><div ref={node} className="live-map" aria-label={tr('Последняя переданная позиция')}/></>:<p role="status">{msg||tr('Актуальной позиции нет')}</p>}<small>{tr('Обновление каждые 10 секунд. История перемещений по ссылке недоступна.')}</small></main>
}
