import { tr, locale } from './i18n.ts';
import {addDays,bounds,dateValue,displayDate,isoDate} from './analytics.ts';
import type {GeoPoint,Period,Track} from './types.ts';
export type MapLayer = 'all'|'planned'|'actual'|'heat';
export interface MapActivity {heatAllowed?:boolean;key:string;date:string;userId:string;mine:boolean;name:string;color:string;photo:string|null;distanceM:number;durationSec:number|null;point:GeoPoint|null;route:Track|null}
export function shiftMapPeriod(period:Period,date:string,by:number){
 const d=dateValue(date),y=d.getUTCFullYear(),m=d.getUTCMonth();
 return period==='week'?addDays(date,by*7):isoDate(new Date(Date.UTC(y+(period==='year'?by:0),period==='year'?0:m+by,1,12)));
}
export function mapPeriodLabel(period:Period,date:string){
 if(period==='year')return date.slice(0,4);
 if(period==='month')return dateValue(date).toLocaleDateString(locale,{month:'long',year:'numeric',timeZone:'UTC'}).replace(/\s*г\.$/,'');
 const {start,end}=bounds(period,date);return displayDate(start)+' – '+displayDate(end)+' '+end.slice(0,4);
}
export function locationOf(r:MapActivity):[number,number]|undefined {
 const p=r.route?.find(s=>s.length)?.[0];
 return p??(r.point?[r.point.lat,r.point.lon]:undefined);
}
export function initialsOf(name:string){return name.trim().split(/\s+/).filter(Boolean).slice(0,2).map(n=>Array.from(n)[0]).join('').toLocaleUpperCase('ru')||'•'}
export const mapKm=(metres:number)=>new Intl.NumberFormat(locale,{maximumFractionDigits:2}).format(metres/1000)+tr(' км');
