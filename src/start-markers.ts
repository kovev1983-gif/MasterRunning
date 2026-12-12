import { tr } from './domain/i18n.ts';
import {eventClock} from './domain/event-time';
import {numberRu} from './domain/analytics';
import {initialsOf} from './domain/activity-map';
import {startDateLabel,hostOf} from './domain/planned-start';
import type {GeoPoint,RunEvent} from './domain/types';

const symbolPaths={
 flag:['M5 21V4','M5 4c5-4 9 4 14 0v9c-5 4-9-4-14 0'],
 people:['M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2','M14 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0','M20 21v-2a4 4 0 0 0-3-3.87','M16 3.13a4 4 0 0 1 0 7.75']
};
function icon(kind:keyof typeof symbolPaths){const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');for(const d of symbolPaths[kind]){const p=document.createElementNS(ns,'path');p.setAttribute('d',d);svg.append(p)}return svg}
export function nearbyStarts(events:RunEvent[],project?:(p:GeoPoint)=>{x:number;y:number},compact=false){
 const result:{point:GeoPoint,rows:RunEvent[],x:number,y:number}[]=[];
 for(const e of [...events].sort((a,b)=>(a.date+a.time+a.id).localeCompare(b.date+b.time+b.id))){
  if(!e.geo)continue;const {x,y}=project?project(e.geo):{x:e.geo.lon,y:e.geo.lat};
  const cluster=result.find(c=>project?Math.abs(c.x-x)<(compact?119:178)&&Math.abs(c.y-y)<44:c.x===x&&c.y===y);
  if(cluster)cluster.rows.push(e);else result.push({point:e.geo,rows:[e],x,y});
 }return result;
}
export function startMarker(rows:RunEvent[],select:(id:string)=>void,year:number,chooseGroup:(ids:string[])=>void,compact:boolean){
 const group=document.createElement('div');group.className='start-marker-stack'+(compact?' compact':'');const list=document.createElement('div');list.className='start-marker-list';group.append(list);
 if(rows.length>1){const btn=document.createElement('button');btn.type='button';btn.className='start-group-pin';btn.setAttribute('aria-label',tr('Плановые старты рядом · ')+rows.length);btn.title=tr('Выбрать забег');btn.append(icon('flag'),String(rows.length));btn.onclick=ev=>{ev.stopPropagation();chooseGroup(rows.map(e=>e.id))};list.append(btn);group.classList.add('grouped');return group}
 for(const e of rows){const btn=document.createElement('button'),date=document.createElement('time'),count=document.createElement('span'),km=document.createElement('strong');
  btn.type='button';btn.className='start-marker-chip';btn.setAttribute('aria-label',tr('Старт · ')+e.title);btn.setAttribute('aria-haspopup','true');
  const host=hostOf(e),badge=document.createElement('span'),face=document.createElement('span'),name=document.createElement('span');
  badge.className='start-marker-host';badge.title=tr('Организатор · ')+host.name;face.className='start-face';face.textContent=initialsOf(host.name);name.className='start-marker-name';name.textContent=host.name.split(/\s+/)[0];badge.append(face,name);
  if(host.photo){const img=document.createElement('img');img.alt='';img.src=host.photo;img.decoding='async';img.onerror=()=>img.remove();face.append(img)}
  date.dateTime=eventClock(e).date;date.textContent=startDateLabel(date.dateTime,year);count.className='start-marker-count';count.append(icon('people'),String(e.participantIds.length));km.textContent=numberRu(e.distanceKm,3)+tr(' км');
  btn.setAttribute('aria-description',tr('Организатор ')+host.name+' · '+date.textContent+' · '+e.participantIds.length+tr(' чел. · ')+km.textContent);btn.append(badge,date,count,km);
  btn.onpointerenter=ev=>{if(ev.pointerType==='mouse')select(e.id)};btn.onfocus=()=>select(e.id);btn.onclick=ev=>{ev.stopPropagation();select(e.id)};list.append(btn);
 }return group;
}
