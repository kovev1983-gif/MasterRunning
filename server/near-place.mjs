import {existsSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {fileURLToPath} from 'node:url';
import {requireValue} from './validation.mjs';

const scale=100000, metresPerDegree=111195, radius=300;
const path=fileURLToPath(new URL('./data/start-places.sqlite',import.meta.url));
// Coordinates in the spatial index are integers in hundred-thousandths of a degree.
function inRing(x,y,ring){
 let inside=false;
 for(let i=0,j=ring.length-1;i<ring.length;j=i++){
  const [a,b]=ring[i],[c,d]=ring[j];
  if((x-a)*(d-b)===(y-b)*(c-a)&&x>=Math.min(a,c)&&x<=Math.max(a,c)&&y>=Math.min(b,d)&&y<=Math.max(b,d))return true;
  if((b>y)!==(d>y)&&x<(c-a)*(y-b)/(d-b)+a)inside=!inside;
 }return inside;
}
const named=r=>r.area&&r.label!==r.area?r.label+', '+r.area:r.label;
export function createReverseLookup(file=path){
 let db,parks,places;
 function lookup(p){
  requireValue(p&&Number.isFinite(p.lat)&&Number.isFinite(p.lon)&&Math.abs(p.lat)<=85&&Math.abs(p.lon)<=180,'Проверь координаты точки');
  if(!db && file===path && !existsSync(file))return null;
  if(!db){
   const next=new DatabaseSync(file,{readOnly:true});
   try {
    parks=next.prepare('SELECT p.label,p.area,p.rings FROM park_bounds b JOIN parks p ON p.id=b.id WHERE b.west<=? AND b.east>=? AND b.south<=? AND b.north>=? ORDER BY (b.east-b.west)*1.0*(b.north-b.south),p.id');
    places=next.prepare('SELECT label,area,lat,lon,kind FROM places WHERE CAST(lat/1000 AS INTEGER) IN (?,?) AND CAST(lon/1000 AS INTEGER) BETWEEN ? AND ? AND lat BETWEEN ? AND ? AND lon BETWEEN ? AND ?');
    db=next;
   }catch(error){next.close();throw error}
  }
  const x=Math.round(p.lon*scale),y=Math.round(p.lat*scale);
  for(const area of parks.iterate(x,x,y,y)){
   const [outer,...holes]=JSON.parse(area.rings);
   if(inRing(x,y,outer)&&!holes.some(h=>inRing(x,y,h)))return {label:named(area),kind:'park',distanceM:0};
  }
  const cos=Math.cos(p.lat*Math.PI/180),dy=Math.ceil(radius/metresPerDegree*scale),dx=Math.ceil(dy/cos),cell=v=>Math.trunc(v/1000);
  const bounds=[y-dy,y+dy,x-dx,x+dx];
  let best=null,score=Infinity;
  for(const r of places.iterate(...bounds.map(cell),...bounds)){
   const d=metresPerDegree/scale*Math.hypot((r.lon-x)*cos,r.lat-y);
   if(d>(r.kind===1?150:r.kind===2?radius:160))continue;
   const s=d+(r.kind===2?12:r.kind===0?18:0);
   if(s<score){score=s;best={label:named(r),kind:r.kind===1?'address':r.kind===2?'street':'place',distanceM:Math.round(d)}}
  }
  return best;
 }
 lookup.close=()=>{db?.close();db=undefined};return lookup;
}
export const reverseStart=createReverseLookup();
export function suggestedMeetingPoint(p){
 try{return reverseStart(p)?.label.slice(0,100)??''}catch(e){if(e.code==='ERR_SQLITE_ERROR'||e.code==='ENOENT')return '';throw e}
}
