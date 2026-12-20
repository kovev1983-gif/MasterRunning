import { tr } from './domain/i18n.ts';
import { accentStyle, getPremiumTheme } from './domain/appearance';
import {LocateFixed,Maximize2,Check} from 'lucide-react';
import {createPortal} from 'react-dom';
import {lineColor} from './domain/event-map';
import type {EventLine} from './domain/event-map';
import {addBase,type BaseMode} from './map-base';
export {addBase,archivePath,type BaseMode} from './map-base';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {useEffect,useRef,useState} from 'react';
import type {GeoPoint} from './domain/types';
export const centres = [
 {get name() { return tr('Москва и область'); },lat:55.752,lon:37.617},{get name() { return tr('Тюмень и область'); },lat:57.153,lon:65.534},{get name() { return tr('Новосибирск'); },lat:55.030,lon:82.920},{get name() { return tr('Екатеринбург'); },lat:56.839,lon:60.605},{get name() { return tr('Краснодарский край'); },lat:45.035,lon:38.976}
];
export function MapControls({map,mode,setMode,onLocate}:{map:()=>L.Map|null;mode:BaseMode;setMode:(s:BaseMode)=>void;onLocate?:()=>void}) {
 return <><div className="geo-controls"><select aria-label={tr('Территория карты')} defaultValue="" onChange={e=>{const v=centres[Number(e.target.value)];if(v){map()?.setView([v.lat,v.lon],14);setMode('local')}e.target.value=''}}><option value="" disabled>{tr('Регион')}</option>{centres.map((v,i)=><option key={v.name} value={i}>{v.name}</option>)}</select><select aria-label={tr('Источник карты')} value={mode} onChange={e=>setMode(e.target.value as BaseMode)}><option value="local">{tr('Региональные карты')}</option><option value="world">{tr('Мир · OSM')}</option><option value="satellite">{tr('Спутник')}</option></select>{onLocate&&<button type="button" className="geo-icon" aria-label={tr('Моя позиция')} title={tr('Моя позиция')} onClick={onLocate}><LocateFixed size={18}/></button>}</div></>
}
function FullMapDialog({children,dark,accent,close}:{children:React.ReactNode;dark:boolean;accent?:string;close:()=>void}){const el=useRef<HTMLDialogElement>(null);useEffect(()=>{const d=el.current;if(d&&!d.open)d.showModal();return()=>{if(d?.open)d.close()}},[]);return <dialog ref={el} onCancel={e=>{e.preventDefault();close()}} aria-label={tr('Карта на весь экран')} className={'geo-full-dialog app-shell'+(dark?' dark':'')} style={accentStyle(accent,dark)} data-premium={getPremiumTheme(accent)?.id} data-theme={dark?'dark':'light'}>{children}</dialog>}
export default function GeoMap({value,onChoose,height=205,label,placeHint,lines,edge=false,onShrink,followValue=false}:{placeHint?:string;followValue?:boolean;edge?:boolean;onShrink?:()=>void;lines?:EventLine[];value?:GeoPoint;onChoose?:(p:GeoPoint)=>void;height?:number;label?:string}) {
 const el=useRef<HTMLDivElement>(null),map=useRef<L.Map|null>(null),choose=useRef(onChoose);choose.current=onChoose;
 const [mode,setMode]=useState<BaseMode>('local'),[err,setErr]=useState(''),[expanded,Expand]=useState(false);const toggle=useRef<HTMLButtonElement>(null),back=useRef<HTMLButtonElement>(null);
 useEffect(()=>{if(!onShrink)return;back.current?.focus();const key=(e:KeyboardEvent)=>{if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();onShrink()}};window.addEventListener('keydown',key,true);return()=>window.removeEventListener('keydown',key,true)},[!!onShrink]);
 useEffect(()=>{if(!el.current)return;const m=L.map(el.current,{zoomControl:true,scrollWheelZoom:edge}).setView(value?[value.lat,value.lon]:[centres[0].lat,centres[0].lon],14);m.attributionControl.setPrefix(false);map.current=m;
 m.on('click',e=>choose.current?.({lat:e.latlng.lat,lon:((e.latlng.lng+540)%360)-180}));
 const resize=new ResizeObserver(()=>m.invalidateSize());resize.observe(el.current);return()=>{resize.disconnect();m.remove();map.current=null}},[]);
 useEffect(()=>{if(!map.current)return;setErr('');const l=addBase(map.current,mode);l.on('tileerror',()=>setErr(tr('Карту не удалось загрузить')));return()=>{l.remove()}},[mode]);
 useEffect(()=>{if(!map.current||!value)return;if(followValue&&!map.current.getBounds().pad(-.08).contains([value.lat,value.lon]))map.current.setView([value.lat,value.lon],16,{animate:false});const l=L.circleMarker([value.lat,value.lon],{radius:8,color:'#fff',weight:3,fillColor:'#166f46',fillOpacity:1}).addTo(map.current);return()=>{l.remove()}},[value?.lat,value?.lon]);
 const fitted=useRef(false);
 useEffect(()=>{const m=map.current;if(!m||!lines?.length){fitted.current=false;return}const g=L.featureGroup().addTo(m);for(const r of lines){const name=document.createElement('span');name.textContent=r.name;L.polyline(r.route,{color:lineColor(r.userId),weight:4,opacity:.85}).addTo(g).bindTooltip(name)}const b=g.getBounds();if(value)b.extend([value.lat,value.lon]);if(!fitted.current&&b.isValid()){m.fitBounds(b,{padding:[12,12],maxZoom:16});fitted.current=true}return()=>{g.remove()}},[lines,value?.lat,value?.lon]);
 const locate=()=>{if(!navigator.geolocation){setErr(tr('Геолокация недоступна'));return}navigator.geolocation.getCurrentPosition(p=>{setErr('');map.current?.setView([p.coords.latitude,p.coords.longitude],16)},()=>setErr(tr('Не удалось определить местоположение')),{timeout:12000})};
 const closeFull=()=>{Expand(false);requestAnimationFrame(()=>toggle.current?.focus())};
 const themeRoot=el.current?.closest<HTMLElement>('[data-theme]');
 const dark=themeRoot?.dataset.theme==='dark',accent=themeRoot?.dataset.premium;
 return <div className={edge?'geo-edge':'geo-embedded'}><div className="geo-tools"><MapControls map={()=>map.current} mode={mode} setMode={setMode} onLocate={onChoose?locate:undefined}/>{!edge&&<button type="button" className="geo-expand geo-icon" aria-label={tr('На весь экран')} title={tr('На весь экран')} ref={toggle} onClick={()=>Expand(true)}><Maximize2 size={17}/></button>}{onShrink&&<button type="button" ref={back} className="geo-expand geo-icon" aria-label={tr('Готово')} title={tr('Готово')} onClick={onShrink}><Check size={18}/></button>}</div><div ref={el} className="geo-picker" style={edge?undefined:{height}} aria-label={label??(onChoose?tr('Выбрать точку старта на карте'):tr('Точка старта на карте'))}/>{value&&<small className="geo-coordinates" aria-live="polite">{placeHint&&placeHint+' · '}{value.lat.toFixed(5)}, {value.lon.toFixed(5)}</small>}{err&&<small className="geo-error" role="status">{err}</small>}{expanded&&createPortal(<FullMapDialog dark={dark} accent={accent} close={closeFull}><GeoMap edge onShrink={closeFull} value={value} onChoose={onChoose} label={label} placeHint={placeHint} lines={lines}/></FullMapDialog>,document.body)}</div>
}
