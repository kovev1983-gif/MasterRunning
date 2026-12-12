import {bounds,validDate} from '../src/domain/analytics.ts';
import {choice,recordId,requireValue} from './validation.mjs';

export async function mapPhoto(db,owner,id){
 const {rows}=await db.query(`SELECT a.avatar FROM accounts a WHERE a.id=$2 AND a.avatar IS NOT NULL AND
 (a.id=$1 OR EXISTS(SELECT 1 FROM memberships m JOIN memberships p USING(group_id) WHERE m.user_id=$1 AND p.user_id=a.id)
 OR (NOT a.hide_map_runs AND EXISTS(SELECT 1 FROM trainings t WHERE t.owner_id=a.id AND t.public_route AND t.share_route AND t.import_vendor IS DISTINCT FROM 'strava' AND t.deleted_at IS NULL)))`,[owner,recordId(id)]);
 requireValue(rows.length,'Фото недоступно',404);return Buffer.from(rows[0].avatar,'base64');
}

export async function activityMap(db,owner,q){
 const period=choice(q.get('period')??'week',['week','month','year'],'Выбери период');
 const anchor=q.get('date');requireValue(typeof anchor==='string'&&validDate(anchor)&&anchor>='1900-01-01','Проверь дату');
 const audience=choice(q.get('scope')??'mine',['mine','group','all'],'Проверь видимость');
 const heatOnly=q.get('heat')==='1';
 const club=q.get('club')?recordId(q.get('club')):null;
 if(club)requireValue((await db.query('SELECT 1 FROM memberships WHERE group_id=$1 AND user_id=$2',[club,owner])).rows.length,'Группа недоступна',403);
 const {start,end}=bounds(period,anchor);
 const cursor=q.get('after'),parts=cursor?/^(\d{4}-\d{2}-\d{2})\.(t-[\w-]{10,85}|s-\d{1,19})$/.exec(cursor):null;
 requireValue(!cursor||(parts&&validDate(parts[1])&&parts[1]>=start&&parts[1]<=end),'Некорректная страница карты');
 const result=await db.query(`WITH peers AS (SELECT DISTINCT other.user_id FROM memberships mine JOIN memberships other ON other.group_id=mine.group_id WHERE mine.user_id=$1 AND ($3::text IS NULL OR mine.group_id=$3)), data AS (
  SELECT 't-'||t.id AS key,t.day,t.owner_id,t.distance_m,t.duration_sec,t.start_point AS point,(t.route IS NOT NULL AND lower(coalesce(t.import_vendor,''))<>'strava') AS heat_ok,COALESCE(t.route,pr.route) AS route,t.share_route,t.public_route
  FROM trainings t LEFT JOIN LATERAL (SELECT p.route FROM private_service_runs p WHERE t.owner_id=$1 AND p.owner_id=$1 AND p.provider='strava' AND p.fetched_at>now()-interval '7 days' AND p.route IS NOT NULL AND (p.training_id=t.id OR (p.training_id IS NULL AND p.started=t.import_start AND p.distance_m=t.import_distance_m)) ORDER BY (p.training_id IS NOT NULL) DESC,p.source_id LIMIT 1) pr ON t.owner_id=$1
  WHERE t.deleted_at IS NULL AND t.day BETWEEN $4::date AND $5::date AND (t.owner_id=$1 OR (t.share_route AND t.import_vendor IS DISTINCT FROM 'strava' AND NOT EXISTS(SELECT 1 FROM accounts a WHERE a.id=t.owner_id AND a.hide_map_runs) AND (($2::text='group' AND t.owner_id IN(SELECT user_id FROM peers)) OR ($2::text='all' AND t.public_route))))
  UNION ALL
  SELECT 's-'||p.source_id,(to_timestamp(p.started) AT TIME ZONE 'Europe/Moscow')::date,p.owner_id,p.distance_m,p.duration_sec,NULL::jsonb,false,p.route,false,false FROM private_service_runs p
  WHERE p.owner_id=$1 AND p.provider='strava' AND p.fetched_at>now()-interval '7 days' AND (to_timestamp(p.started) AT TIME ZONE 'Europe/Moscow')::date BETWEEN $4::date AND $5::date AND p.training_id IS NULL AND NOT EXISTS(SELECT 1 FROM trainings t WHERE t.owner_id=p.owner_id AND t.import_start=p.started AND t.import_distance_m=p.distance_m)
 )
 SELECT d.key,d.day::text AS date,d.distance_m AS "distanceM",d.duration_sec AS "durationSec",d.point,d.route,d.heat_ok AS "heatAllowed",a.id AS "userId",a.name,a.color,CASE WHEN a.avatar IS NOT NULL THEN 'api/map-photos/'||a.id||'?v='||a.version END AS photo,(a.id=$1) AS mine
 FROM data d JOIN accounts a ON a.id=d.owner_id WHERE ($6::date IS NULL OR (d.day,d.key)<($6::date,$7::text))
 AND (NOT $8::boolean OR (d.heat_ok AND ($2='mine' OR (d.share_route AND NOT a.hide_map_runs AND ($2='group' OR d.public_route)))))
 ORDER BY d.day DESC,d.key DESC LIMIT 51`,[owner,audience,club,start,end,parts?.[1]??null,parts?.[2]??null,heatOnly]);
 const rows=result.rows.slice(0,50),last=rows.at(-1);
 return {start,end,rows,next:result.rows.length>50?last.date+'.'+last.key:null};
}
