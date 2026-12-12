import { tr } from './domain/i18n.ts';
import {heatGradient,maxHeatRuns} from './domain/heat';
import {HeatLayer} from './HeatLayer';
import {useState,useEffect,useRef,useCallback,useMemo} from 'react';
import type {RefObject} from 'react';
import L from 'leaflet';
import {ChevronLeft,ChevronRight,LocateFixed,SlidersHorizontal,Route,List,X,Flag,Users} from 'lucide-react';
import {api,connectionMessage} from './account';
import {bounds,displayDate,durationLabel,periodLabels} from './domain/analytics';
import type {Period} from './domain/types';
import {type MapActivity,type MapLayer,locationOf,mapKm,initialsOf,mapPeriodLabel,shiftMapPeriod} from './domain/activity-map';
import {lineColor} from './domain/event-map';
import {Avatar} from './components';
import {SELF_ID} from './domain/analytics';
import {useApp} from './store';

type Chunk={rows:MapActivity[];next:string|null};
type Focus={key:string;date:string}|null;
function avatar(r:MapActivity){
 const face=document.createElement('span');face.className='run-avatar';face.textContent=initialsOf(r.name);
 if(r.photo){const img=document.createElement('img');img.src=r.photo;img.alt='';img.onerror=()=>img.remove();face.append(img)}return face;
}
function RowAvatar({r}:{r:MapActivity}){return <span className="run-avatar">{initialsOf(r.name)}{r.photo&&<img src={r.photo} alt="" onError={e=>{e.currentTarget.style.display='none'}}/>}</span>}
const empty:MapActivity[]=[];
export function MapActivities({layer,setLayer,reportRecords,closeStarts,showStarts,map,tools,showTools,locate,focus,clearFocus,keepView,mode3d,scopeId,selectScope,startRun,startOpen,startPoints}:{layer:MapLayer;setLayer:(v:MapLayer)=>void;reportRecords:(r:MapActivity[])=>void;closeStarts:()=>void;showStarts:()=>void;startPoints:import('./domain/types').GeoPoint[];scopeId:string;selectScope:(v:string)=>void;startRun:()=>void;startOpen:boolean;map:RefObject<L.Map|null>;tools:boolean;showTools:(v:boolean)=>void;locate:()=>void;focus:Focus;clearFocus:()=>void;keepView:boolean;mode3d:boolean}){
 const {state,today,open}=useApp(),actual=layer!=='planned',heat=layer==='heat',scope=scopeId==='mine'?'mine':scopeId==='all'?'all':'group',club=scope==='group'?scopeId:'',[roster,Roster]=useState(false),[period,P]=useState<Period>('month'),[anchor,A]=useState(focus?.date??today),[fetched,R]=useState<MapActivity[]>([]),[loading,B]=useState(true),[error,E]=useState(''),[retry,Q]=useState(0),[selected,K]=useState(''),[list,V]=useState(false),[subset,U]=useState<string[]|null>(null);
 const query=new URLSearchParams({scope,period,date:anchor,...(heat?{heat:'1'}:{}),...(scope==='group'&&club?{club}:{})}).toString();
 const ownRevision=state.trainings.map(t=>t.id+'.'+(t.version??0)).join(',')+'|'+state.groups.map(g=>g.id+'.'+g.memberIds.length).join(',');
 const eventPoints=useRef(startPoints);eventPoints.current=startPoints;const startsKey=startPoints.map(p=>p.lat+','+p.lon).join(';');
 const currentKey=useRef(''),fitted=useRef(''),held=useRef(keepView);held.current=keepView;
 const [loadedQuery,LQ]=useState('');
 const visible=actual&&loadedQuery===query?fetched:empty;
 const rows=useMemo(()=>heat?visible.filter(r=>r.heatAllowed&&r.route?.some(segment=>segment.length>1)):visible,[visible,heat]);
 const without=rows.filter(r=>!locationOf(r));
 const [subsetTitle,setSubsetTitle]=useState('');
 useEffect(()=>{reportRecords(rows)},[reportRecords,rows]);
 useEffect(()=>{K('');Roster(false);V(false);U(null);setSubsetTitle('')},[layer]);
 const clubData=state.groups.find(g=>g.id===club),members=clubData?state.users.filter(u=>clubData.memberIds.includes(u.id)):[];
 const rail=useRef<HTMLDivElement>(null);
 useEffect(()=>{Roster(false);rail.current?.querySelector('[aria-pressed=true]')?.scrollIntoView({block:'nearest',inline:'nearest'})},[scopeId]);
 useEffect(()=>{if(focus){A(focus.date);K(focus.key)}},[focus?.key,focus?.date]);
 useEffect(()=>{let live=true,inflight=false;
  if(currentKey.current!==query){currentKey.current=query;R([]);LQ('');K(focus?.key??'');V(false);U(null)}
  if(!actual){R([]);LQ(query);B(false);E('');return}
  const read=async()=>{if(inflight)return;inflight=true;B(true);E('');try{
   const all:MapActivity[]=[],seen=new Set<string>();let next:string|null=null;
   do{const data:Chunk=await api<Chunk>('activity-map?'+query+(next?'&after='+encodeURIComponent(next):''));if(!live)return;
    for(const row of data.rows){if(!seen.has(row.key)){seen.add(row.key);all.push(row)}}next=data.next;
   }while(next);if(live){R(all);LQ(query)}
  }catch(e){if(live)E(connectionMessage(e))}finally{if(live)B(false);inflight=false}};
  void read();const refresh=()=>{if(!document.hidden)void read()};const timer=window.setInterval(refresh,60000);window.addEventListener('focus',refresh);
  return()=>{live=false;clearInterval(timer);window.removeEventListener('focus',refresh)};
 },[query,ownRevision,retry,actual]);
 const active=rows.find(r=>r.key===selected);
 const fit=useCallback((records:MapActivity[],max=15,includeStarts=false)=>{const m=map.current;if(!m)return;const box=L.latLngBounds([]);if(includeStarts)for(const p of eventPoints.current)box.extend([p.lat,p.lon]);for(const r of records){const p=locationOf(r);if(p)box.extend(p);for(const s of r.route??[])for(const v of s)box.extend(v)}if(box.isValid())m.fitBounds(box,{paddingTopLeft:[35,145],paddingBottomRight:[55,95],maxZoom:max,animate:false})},[map]);
 const pick=useCallback((r:MapActivity)=>{closeStarts();clearFocus();K(r.key);V(false);U(null);showTools(false);fit([r],16)},[fit,showTools,clearFocus,closeStarts]);
 const livePick=useRef(pick);livePick.current=pick;
 useEffect(()=>{if(loadedQuery===query&&(rows.length||startPoints.length)&&!held.current&&fitted.current!==layer+query+'|'+startsKey){fitted.current=layer+query+'|'+startsKey;const r=focus&&rows.find(v=>v.key===focus.key);fit(r?[r]:rows,r?16:14,!r)}},[rows,loadedQuery,query,fit,focus,startsKey,layer]);
 useEffect(()=>{const m=map.current;if(!m||mode3d||heat||!actual)return;const group=L.layerGroup().addTo(m),points=L.layerGroup().addTo(m);
  for(const r of rows){const path=r.route?.filter(s=>s.length>1);if(!path?.length)continue;const on=r.key===selected,stroke=r.mine?'#17673f':lineColor(r.userId);
   if(on)L.polyline(path,{color:'#fff',opacity:.95,weight:9,interactive:false}).addTo(group);
   const l=L.polyline(path,{color:stroke,weight:on?6:4,opacity:selected&&!on ? .38 : .86,className:'activity-track'+(on?' chosen':'')}).addTo(group);l.on('click',()=>livePick.current(r));if(on)l.bringToFront();
  }
  function paint(){if(!m)return;points.clearLayers();const bins=new Map<string,MapActivity[]>();for(const r of rows){const p=locationOf(r);if(!p)continue;const xy=m.project(p,m.getZoom()),key=Math.floor(xy.x/48)+'/'+Math.floor(xy.y/42);const bucket=bins.get(key)??[];bucket.push(r);bins.set(key,bucket)}
   for(const entries of bins.values()){const r=entries.find(x=>x.key===selected)??entries.find(x=>x.mine)??entries[0],p=locationOf(r)!;const pin=document.createElement('span');pin.className='run-map-pin'+(r.mine?' mine':'')+(entries.some(x=>x.key===selected)?' selected':'');pin.append(avatar(r));
    const km=document.createElement('b');km.textContent=mapKm(r.distanceM);pin.append(km);
    if(entries.length>1){const count=document.createElement('i');count.textContent='+'+(entries.length-1);pin.append(count)}
    const label=entries.length>1?tr('Пробежки в этой точке · ')+entries.length:r.name+' · '+mapKm(r.distanceM)+' · '+r.date;
    const marker=L.marker(p,{keyboard:true,title:label,alt:label,icon:L.divIcon({html:pin,className:'activity-marker',iconSize:[58,50],iconAnchor:[29,47]}),zIndexOffset:r.key===selected?1000:r.mine?100:0}).addTo(points);
    marker.getElement()?.setAttribute('aria-label',label);marker.on('click',()=>{if(entries.length===1)livePick.current(r);else{closeStarts();setSubsetTitle(tr('Пробежки в этой точке'));U(entries.map(x=>x.key));V(true);showTools(false)}});
   }
  }
  paint();m.on('zoomend',paint);return()=>{m.off('zoomend',paint);points.remove();group.remove()}
 },[rows,selected,map,showTools,mode3d,heat,actual,closeStarts]);
 function move(p:Period,date:string){clearFocus();K('');P(p);A(date)}
 const next=shiftMapPeriod(period,anchor,1),prev=shiftMapPeriod(period,anchor,-1),future=bounds(period,next).start>today,items=subset?rows.filter(r=>subset.includes(r.key)):rows;
 const listOn=list&&!tools&&!mode3d&&!startOpen;
 return <>
 {heat&&!mode3d&&loadedQuery===query&&<HeatLayer map={map} rows={rows}/>}
 <header className="atlas-top atlas-filterbar map-communities"><div className="map-club-rail" role="group" aria-label={tr('Группы на карте')} ref={rail} onWheel={e=>{if(Math.abs(e.deltaY)>Math.abs(e.deltaX))e.currentTarget.scrollLeft+=e.deltaY}}>{[{id:'mine',name:tr('Мои')},...state.groups,{id:'all',name:tr('Все бегуны')}].map(g=><button type="button" key={g.id} aria-pressed={scopeId===g.id} onClick={()=>{clearFocus();K('');selectScope(g.id)}}>{g.name}</button>)}</div><button type="button" className="atlas-square" aria-label={tr('Инструменты карты')} aria-expanded={tools} onClick={()=>{showTools(!tools);V(false);Roster(false)}}><SlidersHorizontal/></button></header>
 {!tools&&!startOpen&&<div className="atlas-layer-menu"><div className="atlas-layer-switch" role="group" aria-label={tr('Что показать на карте')}>{([['all',tr('Все')],['planned',tr('Плановые')],['actual',tr('Фактические')],['heat',tr('Теплокарта')]] as const).map(([v,n])=><button type="button" key={v} aria-pressed={layer===v} onClick={()=>setLayer(v)}>{n}</button>)}</div>
 {heat&&!mode3d&&!error&&<div className="heat-legend" role="status">{rows.length>0?<><span>{tr('Пробежек')}</span><b>1</b><i aria-hidden="true" style={{backgroundImage:heatGradient}}/><b>{maxHeatRuns}+</b></>:<span>{loading||loadedQuery!==query?tr('Загружаем маршруты…'):tr('За этот период нет доступных GPS-маршрутов')}</span>}</div>}</div>}
 {actual&&!tools&&!mode3d&&!startOpen&&<div className="atlas-time-filter">
 <select aria-label={tr('Период активностей')} value={period} onChange={e=>move(e.target.value as Period,anchor)}>{(['week','month','year'] as const).map(v=><option key={v} value={v}>{periodLabels[v]}</option>)}</select>
 <div className="atlas-date"><button type="button" aria-label={tr('Предыдущий период')} disabled={prev<'1900-01-01'} onClick={()=>move(period,prev)}><ChevronLeft size={16}/></button><button type="button" className="atlas-date-label" title={mapPeriodLabel(period,anchor)+tr(' · Вернуться к текущему периоду')} aria-label={mapPeriodLabel(period,anchor)+tr(' · Вернуться к текущему периоду')} onClick={()=>move(period,today)}>{period==='month'?displayDate(anchor,{month:'short'}).replace('.','')+' '+anchor.slice(2,4):period==='year'?anchor.slice(0,4):bounds(period,anchor).start.slice(8)+'–'+bounds(period,anchor).end.slice(8)+'/'+bounds(period,anchor).end.slice(5,7)}</button><button type="button" aria-label={tr('Следующий период')} disabled={future} onClick={()=>move(period,next)}><ChevronRight size={16}/></button></div>
 </div>}

 {!tools&&!mode3d&&!startOpen&&<><div className="atlas-map-buttons"><button className="atlas-square atlas-start-action" type="button" aria-label={tr('Назначить забег на карте')} title={tr('Назначить забег на карте')} onClick={()=>{V(false);Roster(false);startRun()}}><Flag size={19}/><span>{tr('Старт')}</span></button><button className="atlas-square" type="button" aria-label={tr('Показать все маршруты периода')} onClick={()=>{clearFocus();K('');fit(rows,15,true)}}><Route/></button><button type="button" className="atlas-square" aria-label={tr('Моё местоположение')} onClick={locate}><LocateFixed/></button></div>
 <div className="atlas-bottom">
 {roster&&clubData&&<section className="atlas-list map-roster" aria-label={tr('Участники на карте')}><header><strong>{clubData.name} · {members.length}</strong><button className="atlas-square" aria-label={tr('Закрыть список участников')} onClick={()=>Roster(false)}><X/></button></header>{members.map(u=>{const runs=rows.filter(r=>r.mine?u.id===SELF_ID:r.userId===u.id),located=runs.find(r=>locationOf(r));return <div className="atlas-run" key={u.id}><Avatar size="small" user={u}/><span><strong>{u.name}{u.id===SELF_ID?tr(' · ты'):''}</strong><small>{runs.length?mapKm(runs.reduce((n,r)=>n+r.distanceM,0))+tr(' за период'):tr('Нет открытых пробежек за период')}</small></span>{runs.length>0&&!located&&<button type="button" className="text-button" onClick={()=>{Roster(false);setSubsetTitle(tr('Без GPS'));U(runs.map(r=>r.key));V(true)}}>{tr('Без GPS · ')}{runs.length}</button>}{located&&<button type="button" className="text-button" onClick={()=>{Roster(false);pick(located)}}>{tr('На карте')}</button>}</div>})}</section>}{error&&<div className="atlas-notice" role="alert">{error} <button className="text-button" onClick={()=>Q(n=>n+1)}>{tr('Повторить')}</button></div>}
 {active&&!listOn&&!roster&&<article className="atlas-selection"><RowAvatar r={active}/><span><strong>{active.name} · {mapKm(active.distanceM)}</strong><small>{displayDate(active.date)}{active.durationSec?' · '+durationLabel(active.durationSec):''} · {active.route?.length?tr('GPS-маршрут'):active.point?tr('Точка старта'):tr('Без координат')}</small></span>{!locationOf(active)&&active.mine&&active.key.startsWith('t-')&&<button type="button" className="text-button" onClick={()=>open({type:'training',id:active.key.slice(2),pickStart:true})}>{tr('Отметить старт')}</button>}<button type="button" className="atlas-square" aria-label={tr('Снять выделение пробежки')} onClick={()=>{clearFocus();K('')}}><X/></button></article>}
 {listOn&&<section className="atlas-list" aria-label={tr('Список активностей')}><header><strong>{subset?(subsetTitle||tr('Пробежки в этой точке')):tr('Активности за период')}</strong><button className="atlas-square" type="button" aria-label={tr('Закрыть список')} onClick={()=>{V(false);U(null)}}><X/></button></header>{subsetTitle===tr('Без GPS')&&subset&&<p>{tr('У этих пробежек нет координат. Автор может отметить место старта.')}</p>}{!items.length&&!loading&&<p>{tr('В этом периоде пока нет пробежек')}{scope==='group'?tr(' с доступом для группы'):''}.</p>}{items.map(r=><button type="button" key={r.key} className="atlas-run" onClick={()=>pick(r)}><RowAvatar r={r}/><span><strong>{r.mine?tr('Я · '):''}{r.name}</strong><small>{displayDate(r.date)} · {r.route?.length?tr('GPS-маршрут'):r.point?tr('Точка старта'):tr('Без координат')}</small></span><b>{mapKm(r.distanceM)}</b></button>)}</section>}
 <div className="atlas-summary-row">{!actual?<button type="button" className="atlas-summary" onClick={showStarts}><Flag size={17}/>{tr('Плановые старты · ')}{startPoints.length}</button>:<>{without.length>0&&<button type="button" className="atlas-missing" aria-label={tr('Без GPS · ')+without.length} onClick={()=>{closeStarts();Roster(false);K('');setSubsetTitle(tr('Без GPS'));U(without.map(r=>r.key));V(true)}}>{tr('Без GPS · ')}{without.length}</button>}{clubData&&<button type="button" className="atlas-members" title={tr('Участники группы')} aria-label={tr('Участники группы · ')+members.length} aria-expanded={roster} onClick={()=>{V(false);K('');Roster(!roster)}}><Users size={18}/>{members.length}</button>}<button type="button" className="atlas-summary" aria-expanded={listOn} onClick={()=>{closeStarts();Roster(false);setSubsetTitle('');U(null);V(!listOn)}}><List size={19}/><span>{loading?tr('Загружаем активности…'):tr('Пробежек · ')+rows.length}</span><strong>{mapKm(rows.reduce((n,r)=>n+r.distanceM,0))}</strong></button></>}</div></div></>}
 </>;
}
