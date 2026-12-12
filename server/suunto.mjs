import {createHash,createHmac,timingSafeEqual} from 'node:crypto';
import {gunzipSync} from 'node:zlib';
import {fitRuns} from '../src/domain/fit.ts';
import {maxFitBytes} from '../src/domain/types.ts';
import {requireValue} from './validation.mjs';
import {ok,upstream,upstreamBytes} from './wearables-http.mjs';

const api = 'https://cloudapi.suunto.com/v3/workouts';
const sports = new Set([1,22,53,59,60,103,115]);
const dayMs = 86400000;
const pageSize = 100;
const fitsPerPull = 4;
const validKey = key => /^[A-Za-z0-9._:-]{1,200}$/.test(key) && key!=='.' && key!=='..';

export function suuntoAccountHash(key,username) {
  return key && typeof username==='string' && username.length>0 && username.length<=256
    ? createHmac('sha256',key).update('suunto:user:').update(username).digest('hex') : null;
}

export async function receiveSuuntoNotice(db,key,secret,raw,signature) {
  requireValue(key && secret,'Уведомления Suunto ещё не настроены',503);
  const expected=createHmac('sha256',secret).update(raw).digest();
  requireValue(typeof signature==='string' && /^[a-f0-9]{64}$/i.test(signature) &&
    timingSafeEqual(expected,Buffer.from(signature,'hex')),'Suunto не подтвердила уведомление',403);
  let event;
  try { event=JSON.parse(raw.toString('utf8')); } catch { requireValue(false,'Неверный формат уведомления',400); }
  if(event?.type!=='WORKOUT_CREATED') return {ok:true};
  const hash=suuntoAccountHash(key,event.username), workoutKey=String(event.workout?.workoutKey ?? '');
  requireValue(hash && validKey(workoutKey),'В уведомлении отсутствует пробежка',400);
  if (event.workout.activityId!=null && !sports.has(Number(event.workout.activityId))) return {ok:true};
  await db.query(`WITH fresh AS (
    INSERT INTO suunto_notices(owner_id,workout_key)
    SELECT owner_id,$2 FROM sync_links WHERE provider='suunto' AND auto_sync AND suunto_user_hash=$1
    ON CONFLICT DO NOTHING RETURNING owner_id)
    UPDATE sync_links SET next_sync=LEAST(next_sync,now()) WHERE provider='suunto' AND auto_sync
      AND suunto_user_hash=$1 AND owner_id IN (SELECT owner_id FROM fresh)`,[hash,workoutKey]);
  return {ok:true};
}

export function suuntoUser(tokenResponse) {
  let user = tokenResponse.user;
  if (!user) {
    // This token came from Suunto's HTTPS token endpoint. The claim only namespaces workout keys.
    try { user = JSON.parse(Buffer.from(tokenResponse.access_token.split('.')[1],'base64url')).user; }
    catch { return null; }
  }
  return typeof user==='string' && user.length>0 && user.length<=256 ? user : null;
}

function entries(data) {
  const rows = Array.isArray(data?.payload) ? data.payload : data?.payload?.workouts ?? data?.workouts ?? data;
  requireValue(!data?.error && Array.isArray(rows),'Suunto вернула неизвестный формат тренировок',502);
  return rows;
}

export function suuntoSummaries(data) {
  const runs=[];
  for (const a of entries(data)) {
    if (!a || !sports.has(Number(a.activityId))) continue;
    const start=Math.floor(Number(a.startTime)/1000);
    const distanceM=Math.round(a.totalDistance);
    const durationSec=Math.round(a.totalTime) || null;
    if (!Number.isSafeInteger(start) || start<631065600 || start>Date.now()/1000+300 ||
        !Number.isSafeInteger(distanceM) || distanceM<1 || distanceM>1000000 ||
        (durationSec!==null && (!Number.isSafeInteger(durationSec) || durationSec<1 || durationSec>172800))) continue;
    const sourceId=String(a.workoutKey ?? '');
    runs.push({vendor:'suunto',start,distanceM,durationSec,
      ...(validKey(sourceId) ? {sourceId} : {}),
      ...(a.isPrivate===true || String(a.visibility).toLowerCase()==='private' ? {mapAudience:'private'} : {})});
  }
  return runs.sort((a,b)=>b.start-a.start);
}

async function loadRoute(fetcher,headers,run) {
  const response=await upstreamBytes(fetcher,api+'/'+encodeURIComponent(run.sourceId)+'/fit',
    {headers:{...headers,accept:'application/octet-stream'}},maxFitBytes);
  ok(response);
  let bytes=response.bytes;
  if (bytes[0]===31 && bytes[1]===139) bytes=gunzipSync(bytes,{maxOutputLength:maxFitBytes});
  const sessions=fitRuns(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength));
  const match=sessions.sort((a,b)=>Math.abs(a.start-run.start)-Math.abs(b.start-run.start))[0];
  if (!match || Math.abs(match.start-run.start)>120) throw new Error('Время старта FIT отличается от сводки');
  return match.route;
}

export async function suuntoRuns(fetcher,config,tokens,known=new Map(),notices=[]) {
  const since=Date.now()-30*dayMs;
  const headers={authorization:'Bearer '+tokens.access,'Ocp-Apim-Subscription-Key':config.key,accept:'application/json'};
  const found=new Map();
  for (let offset=0;;offset+=pageSize) {
    requireValue(offset<3000,'Список тренировок Suunto слишком велик. Предыдущие записи сохранены',502);
    const url=new URL(api);
    url.search=new URLSearchParams({since:String(since),limit:String(pageSize),offset:String(offset),'filter-by-modification-time':'false'}).toString();
    const rows=entries(ok(await upstream(fetcher,url.href,{headers},4000000)));
    requireValue(rows.length<=pageSize,'Suunto вернула слишком большую страницу',502);
    for (const run of suuntoSummaries(rows)) {
      if (run.start<Math.floor(since/1000)) continue;
      found.set(run.sourceId ?? run.start+':'+run.distanceM,run);
    }
    if (rows.length<pageSize) break;
  }
  const handled=[],delayed=new Map();
  for (const {workout_key:key,received_at:received} of notices) {
    if (!found.has(key)) {
      const response=await upstream(fetcher,api+'/'+encodeURIComponent(key),{headers});
      if(response.status===404) {
        if(Date.now()-new Date(received).getTime()>dayMs) handled.push(key);
        else delayed.set(key,new Date(Date.now()+600000).toISOString());
        continue;
      }
      const data=ok(response);
      const detail=data?.payload ?? data;
      requireValue(!data?.error && String(detail?.workoutKey)===key,'Suunto вернула другую тренировку',502);
      const [run]=suuntoSummaries([detail]);
      if(run) found.set(key,run);
    }
    handled.push(key);
  }
  const runs=[...found.values()].sort((a,b)=>b.start-a.start);
  for (const run of runs) if(run.sourceId) run.suuntoKey=createHash('sha256').update(JSON.stringify([tokens.remote ?? '',run.sourceId])).digest('hex');
  const pending=runs.filter(r=>r.suuntoKey && !known.has(r.suuntoKey));
  let files=0,retryAt=null;
  for (const run of pending.slice(0,fitsPerPull)) {
    try {
      const route=await loadRoute(fetcher,headers,run);
      if (route?.length) run.route=route;
      run.suuntoFitAfter='infinity'; // A successfully read indoor FIT can have no coordinates.
      files++;
    } catch (e) {
      run.suuntoFitAfter=e.retryAt ?? new Date(Date.now()+3600000).toISOString();
      if (e.upstreamStatus===429 || e.upstreamStatus===401 || e.upstreamStatus===403) {
        retryAt=run.suuntoFitAfter;
        break;
      }
    }
  }
  for (const key of handled) {
    const r=found.get(key);
    if(!r || r.start>=Math.floor(since/1000))continue;
    const previous=known.get(r.suuntoKey);
    if(!previous?.complete && r.suuntoFitAfter!=='infinity')
      delayed.set(key,r.suuntoFitAfter ?? previous?.after ?? new Date(Date.now()+120000).toISOString());
  }
  const waiting=runs.filter(r=>known.get(r.suuntoKey)?.complete===false).length;
  return Object.assign(runs,{files,pending:pending.length-files+waiting,retryAt,
    handled:handled.filter(key=>!delayed.has(key)),delayed,
    moreFits:pending.length>fitsPerPull && !retryAt});
}
