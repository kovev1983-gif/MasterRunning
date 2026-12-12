import {upstream,ok} from './wearables-http.mjs';
export {upstream,ok} from './wearables-http.mjs';
import {shortTrack} from '../src/domain/tracks.ts';
import {suuntoRuns, suuntoSummaries, suuntoUser} from './suunto.mjs';
import {decodeLine} from './private-routes.mjs';
import { HttpError, requireValue } from './validation.mjs';
import {corosRuns} from './coros.mjs';

export const services = {
  coros: {
    token: 'https://mcpeu.coros.com/oauth2/token',
    auth: 'https://mcpeu.coros.com/oauth2/authorize',
    resource: 'https://mcpeu.coros.com/mcp',
    scope: 'mcp.tools offline_access',
  },
  suunto: {
    auth: 'https://cloudapi-oauth.suunto.com/oauth/authorize',
    token: 'https://cloudapi-oauth.suunto.com/oauth/token',
  },
  polar: {
    auth: 'https://flow.polar.com/oauth2/authorization',
    token: 'https://polarremote.com/v2/oauth2/token',
    scope: 'accesslink.read_all',
  },
  strava: {
    auth: 'https://www.strava.com/oauth/authorize',
    token: 'https://www.strava.com/oauth/token',
    scope: 'activity:read,activity:read_all',
  },
};
export async function tokenRequest(fetcher, id, c, fields) {
  const form = { ...fields },
    headers = { accept: 'application/json' };
  if (id === 'coros' || id === 'strava') {
    form.client_id = c.id;
    if (id === 'coros') form.resource = services.coros.resource;
    else if (c.secret) form.client_secret = c.secret;
  } else headers.authorization = 'Basic ' + Buffer.from(c.id + ':' + c.secret).toString('base64');
  return upstream(
    fetcher,
    services[id].token,
    { method: 'POST', headers, body: new URLSearchParams(form) },
    65536,
  );
}
export function cleanTokens(data, prior = {}, provider) {
  requireValue(
    typeof data?.access_token === 'string' && data.access_token.length <= 16384,
    'Сервис не выдал доступ',
    502,
  );
  const seconds = Number(
    data.expires_in ?? (data.expires_at ? data.expires_at - Date.now() / 1000 : 31536000),
  );
  return {
    access: data.access_token,
    refresh: data.refresh_token ?? prior.refresh ?? null,
    until: Date.now() + 1000 * (Number.isFinite(seconds) ? seconds : 0),
    remote: (provider==='suunto' ? suuntoUser(data) : data.x_user_id ?? data.athlete?.id) ?? prior.remote ?? null,
  };
}
function duration(s) {
  const m = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?$/.exec(s ?? '');
  return m ? Number(m[1] || 0) * 3600 + Number(m[2] || 0) * 60 + Number(m[3] || 0) : 0;
}
export function summaries(id, data) {
  if (id === 'suunto') return suuntoSummaries(data);
  const list = data;
  requireValue(Array.isArray(list), 'Неизвестный формат ответа сервиса', 502);
  const runs = [];
  for (const a of list) {
    let start, distance, time;
    if (id === 'strava') {
      if (!['Run', 'TrailRun', 'VirtualRun'].includes(a.sport_type ?? a.type)) continue;
      start = Date.parse(a.start_date) / 1000;
      distance = a.distance;
      time = a.moving_time;
    } else {
      if (
        !['RUNNING', 'JOGGING'].includes(a.sport) &&
        !/^(?:RUNNING|ROAD_RUNNING|TRAIL_RUNNING|TREADMILL_RUNNING|TRACK_AND_FIELD_RUNNING)$/.test(
          a.detailed_sport_info ?? '',
        )
      )
        continue;
      const hasOffset = /(Z|[+-]\d\d:\d\d)$/.test(a.start_time);
      if (!hasOffset && !Number.isFinite(a.start_time_utc_offset)) continue;
      start =
        Date.parse(a.start_time + (hasOffset ? '' : 'Z')) / 1000 -
        (hasOffset ? 0 : a.start_time_utc_offset * 60);
      distance = a.distance;
      time = duration(a.duration);
    }
    start = Math.floor(start);
    distance = Math.round(distance);
    time = Math.round(time) || null;
    if (
      !Number.isSafeInteger(start) ||
      start < 631065600 ||
      start > Date.now() / 1000 + 300 ||
      !Number.isSafeInteger(distance) ||
      distance < 1 ||
      distance > 1e6 ||
      (time !== null && (time < 1 || time > 172800))
    )
      continue;
    const extra = id==='strava' && /^\d{1,19}$/.test(String(a.id)) ? {sourceId:String(a.id),route:decodeLine(a.map?.summary_polyline ?? a.map?.polyline)} : {};
    if(id==='polar'&&Array.isArray(a.route)){const pts=a.route.filter(p=>Number.isFinite(p.latitude)&&Number.isFinite(p.longitude)&&Math.abs(p.latitude)<=90&&Math.abs(p.longitude)<=180).map(p=>[p.latitude,p.longitude]);if(pts.length>1)extra.route=shortTrack([pts])}
    runs.push({ vendor: id, start, distanceM: distance, durationSec: time,...extra });
  }
  runs.sort((a,b)=>b.start-a.start);
  return id==='strava'?runs:runs.slice(0,50);
}
export async function pullWorkouts(fetcher, id, c, tokens, window,known,notices) {
  if (id === 'coros') return corosRuns(fetcher, tokens.access,window,known);
  if (id === 'suunto') return suuntoRuns(fetcher,c,tokens,known,notices);
  const since = Date.now() - 30 * 86400000;
  if(id==='strava'){
    const until=Math.floor(Date.now()/1000)+1,entries=new Map();
    const headers={authorization:'Bearer '+tokens.access,accept:'application/json'};
    for(let page=1;page<=15;page++){
      const url=new URL('https://www.strava.com/api/v3/athlete/activities');
      url.search=new URLSearchParams({after:String(Math.floor(since/1000)),before:String(until),per_page:'200',page:String(page)}).toString();
      const rows=ok(await upstream(fetcher,url.href,{headers},4000000));
      requireValue(Array.isArray(rows)&&rows.length<=200,'Некорректная страница тренировок Strava',502);
      for(const r of summaries(id,rows)){
        if(r.sourceId&&r.start>=Math.floor(since/1000)&&r.start<until)entries.set(r.sourceId,r);
      }
      if(rows.length<200)return [...entries.values()].sort((a,b)=>b.start-a.start);
    }
    throw new HttpError(502,'Список тренировок Strava слишком велик. Предыдущие данные сохранены');
  }
  const url = 'https://www.polaraccesslink.com/v3/exercises?route=true';
  const headers = { authorization: 'Bearer ' + tokens.access, accept: 'application/json' };
  return summaries(id, ok(await upstream(fetcher, url, { headers })));
}
