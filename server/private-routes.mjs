import {shortTrack} from '../src/domain/tracks.ts';
import {requireValue} from './validation.mjs';
export function decodeLine(encoded) {
 if(typeof encoded!=='string'||!encoded.length||encoded.length>200000)return undefined;
 let i=0,lat=0,lon=0;const pts=[];
 const delta=()=>{let n=0,shift=0;while(i<encoded.length&&shift<=30){const b=encoded.charCodeAt(i++)-63;if(b<0||b>63)throw Error();n+=(b&31)*2**shift;if(b<32)return n%2?-(Math.floor(n/2)+1):n/2;shift+=5}throw Error()};
 try{while(i<encoded.length){lat+=delta();lon+=delta();if(Math.abs(lat)>9000000||Math.abs(lon)>18000000)return;pts.push([lat/1e5,lon/1e5])}}catch{return}
 return pts.length>1?shortTrack([pts]):undefined;
}
export async function storePrivate(tx,owner,runs) {
 // Refresh this athlete's recent window atomically. A withdrawn route must disappear.
 await tx.query("DELETE FROM private_service_runs WHERE owner_id=$1 AND provider='strava' AND NOT (source_id IN (SELECT jsonb_array_elements_text($2::jsonb)))",[owner,JSON.stringify(runs.map(r=>r.sourceId).filter(Boolean))]);
 for(const r of runs){if(!r.sourceId)continue;await tx.query("INSERT INTO private_service_runs(owner_id,provider,source_id,started,distance_m,duration_sec,route) VALUES($1,'strava',$2,$3,$4,$5,$6::jsonb) ON CONFLICT(owner_id,provider,source_id) DO UPDATE SET started=excluded.started,distance_m=excluded.distance_m,duration_sec=excluded.duration_sec,route=excluded.route,fetched_at=now()",[owner,r.sourceId,r.start,r.distanceM,r.durationSec,r.route?JSON.stringify(r.route):null])}
}
export async function associate(tx,owner,training,source){
 await tx.query("UPDATE private_service_runs SET training_id=NULL WHERE owner_id=$1 AND training_id=$2",[owner,training]);if(!source)return;
 requireValue(typeof source==="string"&&/^\d{1,19}$/.test(source),"Некорректная пробежка Strava");
 const r=await tx.query("UPDATE private_service_runs SET training_id=$2 WHERE owner_id=$1 AND provider=\x27strava\x27 AND source_id=$3 AND route IS NOT NULL AND fetched_at>now()-interval \x277 days\x27 AND (training_id IS NULL OR training_id=$2) RETURNING source_id",[owner,training,source]);requireValue(r.rows.length,"Маршрут недоступен или уже связан с другой тренировкой",409);
}
export async function privateRuns(db,owner){
 return (await db.query(`SELECT source_id AS id,training_id,started,distance_m,duration_sec,route IS NOT NULL AS mapped,
   (training_id IS NOT NULL OR EXISTS(SELECT 1 FROM trainings t WHERE t.owner_id=p.owner_id AND t.import_start=p.started AND t.import_distance_m=p.distance_m)) AS matched
   FROM private_service_runs p WHERE p.owner_id=$1 AND provider='strava' AND fetched_at>now()-interval '7 days' ORDER BY started DESC`,[owner])).rows.map(r=>({id:r.id,trainingId:r.training_id,start:Number(r.started),distanceM:r.distance_m,durationSec:r.duration_sec,hasRoute:r.mapped,matched:r.matched}));
}
export async function privateRoute(db,owner,id){const r=(await db.query("SELECT route FROM private_service_runs WHERE owner_id=$1 AND provider='strava' AND source_id=$2 AND fetched_at>now()-interval '7 days'",[owner,id])).rows[0];requireValue(r?.route,'У этой пробежки нет доступного маршрута',404);return {route:r.route}}
