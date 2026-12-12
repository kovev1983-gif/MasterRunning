import {existsSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {fileURLToPath} from 'node:url';
import {requireValue} from './validation.mjs';
const defaultFile=fileURLToPath(new URL('./data/start-places.sqlite',import.meta.url));
const norm=s=>s.toLowerCase().replaceAll('ё','е').match(/[а-яa-z0-9]+/g)??[];
const stop=new Set(['г','гор','ул','улица','д','дом','им','имени','обл','город']);
const cities={'москва':[55.752,37.617],'тюмень':[57.153,65.534],'новосибирск':[55.03,82.92],'екатеринбург':[56.839,60.605],'краснодар':[45.035,38.976]};
export function placeSearch(file=defaultFile){
 let db,find,streets;
 const search=(params)=>{
  const q=(params.get('q')??'').trim();requireValue(q.length>=2&&q.length<=140,'Введи адрес или место от 2 до 140 символов');
  const pair=/^(-?\d{1,2}(?:\.\d+)?)\s*[,;]\s*(-?\d{1,3}(?:\.\d+)?)$/.exec(q);
  if(pair){const lat=+pair[1],lon=+pair[2];requireValue(Math.abs(lat)<=85&&Math.abs(lon)<=180,'Проверь координаты');return [{label:lat.toFixed(5)+', '+lon.toFixed(5),point:{lat,lon}}]}
  const words=[...new Set(norm(q).filter(s=>!stop.has(s)))].slice(0,12);if(!words.length)return [];
  const query=words.map(w=>'"'+w+'"'+(/^\d+$/.test(w)||cities[w]?'':'*')).join(' AND ');
  if(!db && file===defaultFile && !existsSync(file))return [];
  if(!db){db=new DatabaseSync(file,{readOnly:true});const sql='SELECT p.*,bm25(idx) rank FROM idx JOIN places p ON p.rowid=idx.rowid WHERE idx MATCH ? ';find=db.prepare(sql+'LIMIT 240');streets=db.prepare(sql+'AND p.kind<>1 LIMIT 120')}
  const have=params.has('lat')&&params.has('lon'),lat=Number(params.get('lat')),lon=Number(params.get('lon')),near=have&&Number.isFinite(lat)&&Number.isFinite(lon)&&Math.abs(lat)<=85&&Math.abs(lon)<=180;
  const city=words.find(w=>cities[w]),origin=city?cities[city]:near?[lat,lon]:null;
  const distance=r=>origin?Math.hypot((r.lat/1e5-origin[0]),(r.lon/1e5-origin[1])*Math.cos(origin[0]*Math.PI/180)):0;
  const number=words.find(w=>/^\d/.test(w)),house=r=>number&&r.kind===1&&r.label.split(',').at(-1).trim().toLowerCase()===number?0:1;
  const named=number?[]:streets.all(query),rows=named.length?named:find.all(query);
  const cityMatch=r=>!city||norm(r.area).includes(city)?0:1;
  rows.sort((a,b)=>cityMatch(a)-cityMatch(b)||house(a)-house(b)||a.kind-b.kind||distance(a)-distance(b)||a.rank-b.rank);
  const places=[],seen=new Set();for(const r of rows){
   let area=r.area;const centre=cities[area.toLowerCase()];if(centre&&['Екатеринбург','Новосибирск'].includes(area)&&Math.hypot(r.lat/1e5-centre[0],(r.lon/1e5-centre[1])*.56)>.25)area=area==='Екатеринбург'?'Свердловская область':'Новосибирская область';
   const label=r.label===area?r.label:r.label+', '+area;
   if(seen.has(label))continue;seen.add(label);places.push({label,point:{lat:r.lat/1e5,lon:r.lon/1e5}});if(places.length===8)break;
  }return places;
 };search.close=()=>{db?.close();db=undefined};return search;
}
