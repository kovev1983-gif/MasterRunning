import { tr } from './domain/i18n.ts';
import {useEffect,useRef,useState} from 'react';
import {Map as VectorMap,NavigationControl,addProtocol,setWorkerUrl,Marker,type GeoJSONSource,type StyleSpecification} from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import {nearbyStarts,startMarker} from './start-markers';
import {Protocol} from 'pmtiles';
import worker from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import {locationOf,mapKm,initialsOf,type MapActivity} from './domain/activity-map';
import {lineColor} from './domain/event-map';
import type {RunEvent,Track} from './domain/types';
const protocol=new Protocol();addProtocol('pmtiles',protocol.tile);setWorkerUrl(worker);
export default function Buildings({centre,zoom,route,events,choose,chooseGroup,records,close,year}:{records:MapActivity[];chooseGroup:(ids:string[])=>void;year:number;centre:[number,number];zoom:number;route:Track;events:RunEvent[];choose:(id:string)=>void;close:()=>void}){
 const host=useRef<HTMLDivElement>(null),[error,E]=useState(''),[instance,setInstance]=useState<VectorMap|null>(null);
 useEffect(()=>{if(!host.current)return;let m:VectorMap|undefined;
 const style:StyleSpecification={version:8,sources:{base:{type:'vector',url:'pmtiles://'+new URL('/maps/regions-20261206.pmtiles',location.origin).href,attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> · Protomaps'},track:{type:'geojson',data:{type:'Feature',properties:{},geometry:{type:'MultiLineString',coordinates:route.map(s=>s.map(p=>[p[1],p[0]]))}}}},layers:[
 {id:'paper',type:'background',paint:{'background-color':'#e6ebdf'}},{id:'parks',type:'fill',source:'base','source-layer':'landuse',filter:['in',['get','kind'],['literal',['park','forest','wood','grass','nature_reserve','garden','recreation_ground']]],paint:{'fill-color':'#9ec69e'}},{id:'water',type:'fill',source:'base','source-layer':'water',paint:{'fill-color':'#92cbe0'}},{id:'streets',type:'line',source:'base','source-layer':'roads',paint:{'line-color':'#fff','line-width':['interpolate',['linear'],['zoom'],10,1,18,6]}},{id:'blocks',type:'fill-extrusion',source:'base','source-layer':'buildings',minzoom:12,paint:{'fill-extrusion-color':'#abc3bc','fill-extrusion-base':['to-number',['get','min_height'],0],'fill-extrusion-height':['to-number',['get','height'],6],'fill-extrusion-opacity':0.94}},{id:'my-run',type:'line',source:'track',paint:{'line-color':'#683aae','line-width':5}}]};
 try{m=new VectorMap({container:host.current,style,center:[centre[1],centre[0]],zoom:Math.max(zoom,15),pitch:55,bearing:-18,maxPitch:70,attributionControl:{compact:false}});m.addControl(new NavigationControl({visualizePitch:true}),'top-right');setInstance(m);m.on('error',()=>E(tr('Часть 3D-карты не загрузилась. Можно открыть 2D.')));}catch{E(tr('Для объёмной карты нужен WebGL. На этом устройстве доступна 2D-карта.'))}
 return()=>{m?.remove()}},[]);
 useEffect(()=>{if(!instance)return;let markers:Marker[]=[];
  function paint(){markers.forEach(m=>m.remove());markers=nearbyStarts(events,p=>instance!.project([p.lon,p.lat]),instance!.getZoom()<14).map(({point,rows})=>new Marker({element:startMarker(rows,choose,year,chooseGroup,instance!.getZoom()<14),anchor:'top',offset:[0,7]}).setLngLat([point.lon,point.lat]).addTo(instance!))}
  paint();instance.on('moveend',paint);return()=>{instance.off('moveend',paint);markers.forEach(m=>m.remove())};
 },[instance,events,choose,chooseGroup,year]);
 useEffect(()=>{if(!instance)return;
  const draw=()=>{const source=instance.getSource<GeoJSONSource>('completed-runs'),data={type:'FeatureCollection' as const,features:records.filter(r=>r.route?.some(s=>s.length>=2)).map(r=>({type:'Feature' as const,properties:{color:r.mine?'#146844':lineColor(r.userId)},geometry:{type:'MultiLineString' as const,coordinates:r.route!.filter(s=>s.length>=2).map(s=>s.map(p=>[p[1],p[0]]))}}))};
   if(source)source.setData(data);else{instance.addSource('completed-runs',{type:'geojson',data});instance.addLayer({id:'completed-lines',type:'line',source:'completed-runs',paint:{'line-width':4,'line-color':['get','color']}})}
   instance.getSource<GeoJSONSource>('track')?.setData({type:'Feature',properties:{},geometry:{type:'MultiLineString',coordinates:route.map(s=>s.map(p=>[p[1],p[0]]))}});
  };
  if(instance.isStyleLoaded())draw();else if(instance.getSource('base'))draw();else instance.once('load',draw);
  let markers:Marker[]=[];function paint(){markers.forEach(m=>m.remove());markers=[];const bins=new Map<string,MapActivity[]>();for(const r of records){const p=locationOf(r);if(!p)continue;const xy=instance!.project([p[1],p[0]]),k=Math.floor(xy.x/46)+'/'+Math.floor(xy.y/40);const bucket=bins.get(k)??[];bucket.push(r);bins.set(k,bucket)}
  for(const rows of bins.values()){const r=rows.find(v=>v.mine)??rows[0],p=locationOf(r)!,el=document.createElement('span');el.className='vector-run';el.title=r.name+' · '+mapKm(r.distanceM);el.setAttribute('aria-label',el.title);const face=document.createElement('span');face.className='start-face';face.textContent=initialsOf(r.name);if(r.photo){const im=document.createElement('img');im.src=r.photo;im.alt='';im.onerror=()=>im.remove();face.append(im)}el.append(face);const b=document.createElement('b');b.textContent=rows.length>1?'×'+rows.length:mapKm(r.distanceM);el.append(b);markers.push(new Marker({element:el,anchor:'bottom',offset:[0,-4]}).setLngLat([p[1],p[0]]).addTo(instance!))}}
  paint();instance.on('moveend',paint);return()=>{instance.off('load',draw);instance.off('moveend',paint);markers.forEach(m=>m.remove())}
 },[instance,records,route]);
 return <div className="three-panel"><div ref={host} className="three-view" aria-label={tr('Объёмные здания на карте')}/><button type="button" className="button button-secondary" onClick={close}>{tr('Вернуться в 2D')}</button>{error&&<small role="status">{error}</small>}</div>
}
