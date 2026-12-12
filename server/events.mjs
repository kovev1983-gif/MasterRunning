import {setEventDirectory,eventTeams} from './shared-directories.mjs';
import tzLookup from '@photostructure/tz-lookup';
import {moscowZone, startInstant, wallTime} from '../src/domain/event-time.ts';
import {suggestedMeetingPoint} from './near-place.mjs';
import {eventJoins,eventVisibility} from './event-access.mjs';
import {randomUUID} from 'node:crypto';
import {validDate} from '../src/domain/analytics.ts';
import {requireValue, recordId, integer, string, token} from './validation.mjs';
const one=async(tx,sql,params)=>(await tx.query(sql,params)).rows[0];
export function point(v) {
 requireValue(v && Number.isFinite(v.lat) && Number.isFinite(v.lon) && Math.abs(v.lat)<=85 && Math.abs(v.lon)<=180,'Отметь точку на карте');
 return {lat:Math.round(v.lat*1e6)/1e6,lon:Math.round(v.lon*1e6)/1e6};
}
export async function publicGroups(tx) {
 return (await tx.query('SELECT g.id,g.name,g.description,g.approve_join AS approval,count(m.user_id)::int members FROM running_groups g LEFT JOIN memberships m ON m.group_id=g.id WHERE NOT g.private GROUP BY g.id ORDER BY lower(g.name),g.id')).rows;
}
function onlineDeadline(e) {
 return Date.parse(e.date+'T'+e.start_clock.slice(0,5)+':00+03:00')+e.online_minutes*60000;
}
// Only the selected club, accepted inter-club starts and unassigned public starts organised by a member.
export async function groupEventFacts(tx,viewer,group,today,terms,past=false){
 return (await tx.query(`WITH visible AS (
 SELECT e.id,e.title,e.day,e.start_clock,e.event_zone,e.created_at,e.finished_at,e.location,e.description,e.planned_pace,e.distance_m,host.name AS organizer
 ${eventJoins} WHERE e.invited_runner IS NULL AND ${eventVisibility}
 AND EXISTS(SELECT 1 FROM memberships me WHERE me.group_id=$2 AND me.user_id=$1)
 AND (e.group_id=$2 OR EXISTS(SELECT 1 FROM event_scoring_groups sg WHERE sg.event_id=e.id AND sg.group_id=$2 AND sg.accepted_at IS NOT NULL)
 OR (e.group_id IS NULL AND e.audience IS DISTINCT FROM 'group' AND EXISTS(SELECT 1 FROM memberships m WHERE m.user_id=host.id AND m.group_id=$2)))),
 ranked AS (SELECT v.*,count(*) OVER()::int AS total,
 (SELECT count(*) FROM unnest($4::text[]) w WHERE lower(v.title||' '||v.organizer||' '||v.location||' '||v.day::text) LIKE '%'||w||'%') hits
 FROM visible v)
 SELECT title,organizer,to_char((day+start_clock::time) AT TIME ZONE 'Europe/Moscow' AT TIME ZONE event_zone,'YYYY-MM-DD') AS date,to_char((day+start_clock::time) AT TIME ZONE 'Europe/Moscow' AT TIME ZONE event_zone,'HH24:MI') AS time,event_zone AS "timeZone",to_char(created_at AT TIME ZONE 'Europe/Moscow','YYYY-MM-DD HH24:MI') AS created,
 day+start_clock::time< (now() AT TIME ZONE 'Europe/Moscow') OR finished_at IS NOT NULL AS past,location,description,planned_pace AS "paceSecondsPerKm",distance_m AS metres,total,
 (SELECT count(*)::int FROM event_members em WHERE em.event_id=v.id) AS participants,
 ARRAY(SELECT a.name FROM event_members em JOIN accounts a ON a.id=em.user_id WHERE em.event_id=v.id ORDER BY em.joined_at,a.name LIMIT 24) AS runners
 FROM ranked v ORDER BY hits DESC,CASE WHEN $5::boolean THEN (day<=$3::date) ELSE (day+start_clock::time >= (now() AT TIME ZONE 'Europe/Moscow') AND finished_at IS NULL) END DESC,abs(day-$3::date),start_clock,title LIMIT 28`,[viewer,group,today,terms,past])).rows;
}
export async function eventHostPhoto(tx,viewer,id){
 const record=await one(tx,`SELECT host.avatar ${eventJoins} WHERE e.id=$2 AND ${eventVisibility}`,[viewer,recordId(id)]);
 requireValue(record?.avatar,'Фото организатора недоступно',404);return Buffer.from(record.avatar,'base64');
}
export async function eventList(tx,viewer) {
 const events=(await tx.query(`SELECT e.*,e.day::text AS date,g.name AS group_name,g.private AS private_group,mine.pace_seconds,mine.muted,mine.remind_hours,mine.share_tracks,host.name AS host_name,host.avatar IS NOT NULL AS host_photo,host.version AS host_version ${eventJoins} WHERE ${eventVisibility} ORDER BY e.day DESC,e.start_clock,e.id`,[viewer])).rows;
 if(!events.length)return [];
 const members=(await tx.query(`SELECT m.event_id,m.user_id AS id,a.name,a.color,coalesce(sum(t.distance_m),0)::int8 distance,coalesce(sum(t.duration_sec),0)::int8 duration,coalesce(sum(t.distance_m) FILTER(WHERE t.duration_sec IS NOT NULL),0)::int8 timed_distance,count(t.id)::int runs,count(t.duration_sec)::int timed_runs FROM event_members m JOIN accounts a ON a.id=m.user_id LEFT JOIN trainings t ON t.event_id=m.event_id AND t.owner_id=m.user_id AND t.deleted_at IS NULL GROUP BY m.event_id,m.user_id,a.name,a.color ORDER BY m.event_id,distance DESC,m.user_id`)).rows;
 const byEvent=new Map();
 for(const r of members){if(!byEvent.has(r.event_id))byEvent.set(r.event_id,[]);byEvent.get(r.event_id).push({id:r.id,name:r.name,color:r.color,distance:Number(r.distance),duration:Number(r.duration),timedDistance:Number(r.timed_distance),runs:r.runs,timedRuns:r.timed_runs})}
 const divisions=await eventTeams(tx,viewer,events.filter(e=>e.score_directory).map(e=>e.id));
 return events.map(e=>{const roster=byEvent.get(e.id)??[];return {id:e.id,organizer:{name:e.host_name,...(e.host_photo?{photo:'api/event-hosts/'+e.id+'/photo?v='+e.host_version}:{})},description:e.description,plannedPace:e.planned_pace??undefined,briefVersion:e.brief_version,audience:e.audience??(e.private_group?'group':'all'),paceSeconds:e.pace_seconds??undefined,scoreDirectory:e.score_directory??undefined,interScore:e.inter_score,scoringTeams:divisions.get(e.id)?.teams,scoreRows:divisions.get(e.id)?.scores,invitee:e.invited_runner??undefined,reply:e.reply??undefined,shareTracks:e.share_tracks??false,muted:e.muted??undefined,remindHours:e.remind_hours??undefined,groupId:e.group_id??'',groupName:e.group_name??'Открытый забег',authorId:e.author_id,title:e.title,date:e.date,time:e.start_clock,timeZone:e.event_zone,distanceKm:e.distance_m/1000,location:e.location,geo:e.online_minutes?undefined:{lat:e.lat,lon:e.lon},onlineMinutes:e.online_minutes??undefined,code:e.invite_code,status:e.finished_at||(e.online_minutes&&Date.now()>=onlineDeadline(e))?'finished':'upcoming',published:!!e.published_at,participantIds:roster.map(p=>p.id),roster}});
}
function brief(c){return [string(c.description,1500,'Сократи описание до 1500 символов',true),c.plannedPace==null?null:integer(c.plannedPace,1,59999,'Укажи темп в минутах и секундах на километр')]}
export async function handleEvent(tx,owner,c) {
 const id=recordId(c.id);
 if(c.type==='event.create'){
 const invite=c.invitee?recordId(c.invitee):null;requireValue(invite!==owner,'Выбери другого участника');if(invite)requireValue(await one(tx,'SELECT 1 FROM accounts WHERE id=$1',[invite]),'Бегун не найден');const group=!invite&&c.groupId?recordId(c.groupId):null;
 if(group)requireValue(await one(tx,'SELECT 1 FROM memberships WHERE user_id=$1 AND group_id=$2',[owner,group]),'Выбери свою группу',403);
 const minutes=c.onlineMinutes==null?null:integer(c.onlineMinutes,30,2880,'Выбери продолжительность онлайн-забега');
 const p=minutes?null:point(c.geo),zone=p?tzLookup(p.lat,p.lon):c.timeZone??moscowZone,instant=startInstant(c.date,c.time,c.timeZone??moscowZone);
 requireValue(validDate(c.date)&&instant&&instant.getTime()>Date.now(),'Выбери будущее местное время старта');
 const canonical=wallTime(instant,moscowZone), local=wallTime(instant,zone),localLabel=local.date+' в '+local.time+(zone===moscowZone?' МСК':' по местному времени');
 const audience=invite?null:c.audience??null;requireValue(audience===null||audience==='all'||(audience==='group'&&group),'Для закрытого старта выбери группу');
 const title=string(c.title,80,'Укажи название забега');
 const location=p?(string(c.location,100,'Сократи место встречи',true)||suggestedMeetingPoint(p)):'Онлайн · каждый на своём маршруте';
 await tx.query('INSERT INTO run_events(id,group_id,author_id,title,day,start_clock,location,lat,lon,distance_m,invite_code,audience,description,planned_pace,event_zone,online_minutes) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)',[id,group,owner,title,canonical.date,canonical.time,location,p?.lat??null,p?.lon??null,integer(c.distanceM,1,1000000,'Проверь дистанцию'),token(),audience,...brief(c),zone,minutes]);
 if(c.directoryId)await setEventDirectory(tx,owner,id,c);
 if(invite){await tx.query("UPDATE run_events SET invited_runner=$2,reply='pending' WHERE id=$1",[id,invite]);await tx.query("INSERT INTO notices(owner_id,kind,title,body,event_id) VALUES($1,'event.pair','Приглашение на совместную пробежку',$2,$3)",[invite,title+' · '+localLabel,id])}
 await tx.query('INSERT INTO event_members(event_id,user_id) VALUES($1,$2)',[id,owner]);
 if(group)await tx.query("INSERT INTO messages(id,group_id,author_id,topic,body) VALUES($1,$2,$3,'events',$4)",[randomUUID(),group,owner,'Новый забег «'+title+'» · '+localLabel+'.']);
 return;
 }
 const e=await one(tx,'SELECT *,day::text AS date FROM run_events WHERE id=$1 FOR UPDATE',[id]);
 requireValue(e&&(!e.invited_runner||e.author_id===owner||e.invited_runner===owner),'Забег не найден',404);
 if(e.online_minutes && (c.type==='event.join'||c.type==='event.reply')){
   requireValue(Date.now()<onlineDeadline(e),'Окно онлайн-забега закрыто',409);
   if(c.join===false||c.accept===false){
     const {rows:[active]}=await tx.query('SELECT 1 FROM event_members WHERE event_id=$1 AND user_id=$2 AND race_started_at<=to_timestamp($3)',[id,owner,Date.now()/1000]);
     requireValue(!active,'Ты уже стартовал. Открой табло, чтобы отметить финиш или сход.',409);
   }
 }
 if(c.type==='event.reply'){requireValue(e.invited_runner===owner,'Это личное приглашение',403);requireValue(!e.finished_at&&typeof c.accept==='boolean','Забег уже завершён или ответ некорректен',409);const reply=c.accept?'accepted':'declined';if(e.reply===reply)return;if(!c.accept)requireValue(!await one(tx,'SELECT 1 FROM trainings WHERE event_id=$1 AND owner_id=$2 AND deleted_at IS NULL',[id,owner]),'К забегу привязана тренировка');await tx.query('UPDATE run_events SET reply=$2 WHERE id=$1',[id,reply]);if(c.accept)await tx.query('INSERT INTO event_members(event_id,user_id) VALUES($1,$2) ON CONFLICT DO NOTHING',[id,owner]);else await tx.query('DELETE FROM event_members WHERE event_id=$1 AND user_id=$2',[id,owner]);await tx.query("INSERT INTO notices(owner_id,kind,title,body,event_id) VALUES($1,'event.answer',$2,$3,$4)",[e.author_id,c.accept?'Приглашение принято':'Приглашение отклонено',e.title,id]);return}
 if(c.type==='event.join')requireValue(!e.invited_runner,'Используй ответ на личное приглашение',403);
 if(c.type==='event.join'&&e.group_id){const group=await one(tx,'SELECT private FROM running_groups WHERE id=$1',[e.group_id]);if(e.audience==='group'||(e.audience==null&&group?.private))requireValue(await one(tx,'SELECT 1 FROM memberships m WHERE m.user_id=$2 AND (m.group_id=$1 OR EXISTS(SELECT 1 FROM event_scoring_groups eg WHERE eg.event_id=$3 AND eg.group_id=m.group_id AND eg.accepted_at IS NOT NULL))',[e.group_id,owner,id]),'Забег доступен только участникам группы',403)}
 if(c.type==='event.pace'){
   requireValue(!e.finished_at,'Забег уже завершён',409);
   const seconds=integer(c.seconds,1,172800,'Введи время больше нуля и не больше 48 часов');
   const member=await one(tx,'UPDATE event_members SET pace_seconds=$3 WHERE event_id=$1 AND user_id=$2 RETURNING user_id',[id,owner,seconds]);
   requireValue(member,'Сначала присоединись к забегу',403);return;
 }
 if(c.type==='event.alert'){requireValue(typeof c.muted==='boolean'&&[0,1,2,6,24].includes(c.hours),'Проверь напоминание');const changed=await one(tx,'UPDATE event_members SET muted=$3,remind_hours=$4 WHERE event_id=$1 AND user_id=$2 RETURNING user_id',[id,owner,c.muted,c.hours]);requireValue(changed,'Только участникам забега',403);return}
 if(c.type==='event.join'){
 requireValue(!e.finished_at,'Забег завершён',409);requireValue(typeof c.join==='boolean','Проверь участие');
 if(c.join)await tx.query('INSERT INTO event_members(event_id,user_id) VALUES($1,$2) ON CONFLICT DO NOTHING',[id,owner]);
 else {requireValue(!await one(tx,'SELECT 1 FROM trainings WHERE event_id=$1 AND owner_id=$2 AND deleted_at IS NULL',[id,owner]),'Сначала отвяжи тренировку от забега',409);await tx.query('DELETE FROM event_members WHERE event_id=$1 AND user_id=$2',[id,owner]);}
 return;
 }
 requireValue(e.author_id===owner||(e.group_id&&await one(tx,'SELECT 1 FROM memberships WHERE group_id=$1 AND user_id=$2 AND is_admin',[e.group_id,owner])),'Управляет организатор забега',403);
 if(e.online_minutes && (c.type==='event.finish'||c.type==='event.publish')){
   requireValue(Date.now()>=onlineDeadline(e),'Окончательные итоги будут доступны после закрытия финиша',409);
   await tx.query('UPDATE run_events SET finished_at=COALESCE(finished_at,to_timestamp($2)) WHERE id=$1',[id,onlineDeadline(e)/1000]);
   if(c.type==='event.finish'||e.published_at)return;
   requireValue(e.group_id,'Выбери группу для публикации');
   const result=await one(tx,'SELECT count(*)::int AS total,count(race_finished_at)::int AS finished FROM event_members WHERE event_id=$1',[id]);
   await tx.query("INSERT INTO messages(id,group_id,author_id,topic,body) VALUES($1,$2,$3,'events',$4)",[randomUUID(),e.group_id,owner,'Онлайн-забег «'+e.title+'» · '+(e.distance_m/1000).toLocaleString('ru-RU')+' км. Финишировали '+result.finished+' из '+result.total+'.']);
   await tx.query('UPDATE run_events SET published_at=now() WHERE id=$1',[id]);return;
 }
 if(c.type==='event.brief'){
   requireValue(!e.finished_at,'Забег уже завершён',409);requireValue(c.version===e.brief_version,'Карточка уже изменилась. Открой её снова.',409);
   await tx.query('UPDATE run_events SET description=$2,planned_pace=$3,brief_version=brief_version+1 WHERE id=$1',[id,...brief(c)]);return;
 }
 if(c.type==='event.finish'){requireValue(Date.parse(e.date+'T'+e.start_clock+':00+03:00')<=Date.now(),'Старт ещё не наступил',409);await tx.query('UPDATE run_events SET finished_at=COALESCE(finished_at,now()) WHERE id=$1',[id]);await tx.query("INSERT INTO notices(owner_id,kind,title,body,group_id,event_id) SELECT m.user_id,'event.finish','Забег завершён',$2||' · '||s.runs||' пробежек, '||round(s.metres/1000.0,2)||' км',$3,$1 FROM event_members m CROSS JOIN (SELECT count(*) runs,coalesce(sum(distance_m),0) metres FROM trainings WHERE event_id=$1 AND deleted_at IS NULL) s WHERE m.event_id=$1 AND NOT m.muted ON CONFLICT DO NOTHING",[id,e.title,e.group_id]);return}
 requireValue(e.finished_at&&e.group_id,'Сначала заверши групповой забег');if(e.published_at)return;
 const total=await one(tx,'SELECT coalesce(sum(distance_m),0) dist,count(DISTINCT owner_id) people,count(*) runs FROM trainings WHERE event_id=$1 AND deleted_at IS NULL',[id]);
 await tx.query("INSERT INTO messages(id,group_id,author_id,topic,body) VALUES($1,$2,$3,'events',$4)",[randomUUID(),e.group_id,owner,'Итоги «'+e.title+'». Вместе '+(Number(total.dist)/1000).toLocaleString('ru-RU')+' км. Участников с результатом — '+total.people+'. Пробежек — '+total.runs+'.']);
 await tx.query('UPDATE run_events SET published_at=now() WHERE id=$1',[id]);
}
export async function checkEventTraining(tx,owner,id,day) {
 if(!id)return null;
 requireValue(await one(tx,'SELECT 1 FROM run_events e JOIN event_members m ON m.event_id=e.id WHERE e.id=$1 AND m.user_id=$2 AND e.day=$3::date',[recordId(id),owner,day]),'Выбери забег в день тренировки, в котором участвуешь');return id;
}
