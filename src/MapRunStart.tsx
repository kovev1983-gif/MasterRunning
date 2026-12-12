import { tr } from './domain/i18n.ts';
import {useEffect,type RefObject} from 'react';
import L from 'leaflet';
import {Flag,X} from 'lucide-react';
import {useStartPlace} from './useStartPlace';
import {StartAddress} from './StartAddress';
import {useApp} from './store';

export function MapRunStart({map,shown,show,hostGroup}:{map:RefObject<L.Map|null>;shown:boolean;show:(v:boolean)=>void;hostGroup:string}){
  const {open}=useApp(),{place,choose,hint}=useStartPlace();
  useEffect(()=>{
    const m=map.current;if(!m)return;
    const container=m.getContainer();
    let press:{id:number;x:number;y:number}|null=null,dragged=false;
    const down=(ev:PointerEvent)=>{
      if(!ev.isPrimary){dragged=true;return}
      press={id:ev.pointerId,x:ev.clientX,y:ev.clientY};dragged=false;
    };
    const move=(ev:PointerEvent)=>{
      if(press?.id===ev.pointerId && Math.hypot(ev.clientX-press.x,ev.clientY-press.y)>6)dragged=true;
    };
    const up=(ev:PointerEvent)=>{move(ev);if(press?.id===ev.pointerId)press=null};
    const cancel=()=>{press=null;dragged=true};
    container.addEventListener('pointerdown',down,true);container.addEventListener('pointermove',move,true);
    container.addEventListener('pointerup',up,true);container.addEventListener('pointercancel',cancel,true);
    function tap(e:L.LeafletMouseEvent){
      // Leaflet can emit a click for a drag that starts during its zoom animation.
      if(dragged||m?.getPane('mapPane')?.classList.contains('leaflet-zoom-anim'))return;
      if((e.originalEvent?.target as Element|null)?.closest('.leaflet-interactive,.leaflet-marker-icon,.leaflet-control'))return;
      const {lat,lng}=e.latlng.wrap();if(Math.abs(lat)>85)return;
      choose({point:{lat,lon:lng},label:''});show(true);
    }
    m.on('click',tap);return()=>{m.off('click',tap);
      container.removeEventListener('pointerdown',down,true);container.removeEventListener('pointermove',move,true);
      container.removeEventListener('pointerup',up,true);container.removeEventListener('pointercancel',cancel,true)};
  },[map,show,choose]);
  useEffect(()=>{if(!shown){choose(undefined);return}const m=map.current;if(!m||!place)return;
    const pin=L.circleMarker([place.point.lat,place.point.lon],{color:'#fff',weight:3,fillColor:'#355dde',fillOpacity:1,radius:10,interactive:false}).addTo(m);
    return()=>{pin.remove()};
  },[map,shown,place,choose]);
  if(!shown)return null;
  return <section className="map-start-sheet" aria-label={tr('Старт с карты')}><header><strong><Flag size={17}/>{tr(' Старт пробежки')}</strong><button className="atlas-square" type="button" aria-label={tr('Отменить выбор старта')} onClick={()=>show(false)}><X size={18}/></button></header>
    <StartAddress near={()=>{const p=map.current?.getCenter();return p?{lat:p.lat,lon:p.lng}:undefined}} onChoose={s=>{choose(s);map.current?.setView([s.point.lat,s.point.lon],16,{animate:false})}}/>
    <small aria-live="polite">{place?(place.label||[hint,place.point.lat.toFixed(5)+', '+place.point.lon.toFixed(5)].filter(Boolean).join(' · ')):tr('Коснись места на карте или найди его по адресу.')}</small>
    {place&&<button type="button" className="button button-primary" onClick={()=>{open({type:'event',startPlace:place,hostGroup});show(false)}}><Flag size={16}/>{tr('К деталям забега')}</button>}
  </section>;
}
