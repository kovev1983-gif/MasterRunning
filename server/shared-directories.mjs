import {randomUUID} from 'node:crypto';
import {recordId,requireValue} from './validation.mjs';
import {saveAttribute,requireAdmin} from './competitions.mjs';
const one=async(d,q,p)=>(await d.query(q,p)).rows[0];
const norm=s=>s.normalize('NFKC').toLocaleLowerCase('ru').replace(/\s+/g,' ').trim();
export async function directoryTemplate(tx,gid,attr){
 const row=await one(tx,'SELECT name,options FROM group_attributes WHERE group_id=$1 AND id=$2 AND NOT archived FOR SHARE',[gid,recordId(attr)]);
 requireValue(row,'Выбери действующий справочник этой группы');return {name:row.name,options:row.options.filter(o=>!o.archived).map(o=>({id:o.id,label:o.label}))};
}
export async function bindDirectory(tx,actor,gid,template,specified){
 let row=specified?await one(tx,'SELECT id,name,options,archived FROM group_attributes WHERE group_id=$1 AND id=$2 FOR SHARE',[gid,recordId(specified)]):await one(tx,'SELECT id,name,options,archived FROM group_attributes WHERE group_id=$1 AND name_key=$2 FOR SHARE',[gid,norm(template.name)]);
 if(!row){
  requireValue(!specified,'Выбери справочник своей группы');
  const id=randomUUID(),options=template.options.map(o=>({id:randomUUID(),label:o.label,archived:false}));
  await saveAttribute(tx,actor,{id,groupId:gid,name:template.name,options});row={id,options};
 }
 requireValue(!row.archived,'Справочник в архиве. Выбери действующий справочник с теми же значениями');
 const active=row.options.filter(o=>!o.archived),canon=new Map(template.options.map(o=>[norm(o.label),o]));
 requireValue(active.length===canon.size&&active.every(o=>canon.has(norm(o.label))),'Значения справочников не совпадают. Нужны '+template.options.map(o=>o.label).join(', '));
 return [row.id,JSON.stringify(Object.fromEntries(active.map(o=>[o.id,canon.get(norm(o.label))])))];
}
export async function setEventDirectory(tx,actor,e,c){
 if(!c.directoryId)return;
 const gid=c.groupId&&recordId(c.groupId);requireValue(gid&&!c.invitee,'Для справочника выбери группу забега');
 const temp=await directoryTemplate(tx,gid,c.directoryId),binding=await bindDirectory(tx,actor,gid,temp,c.directoryId);
 await tx.query('UPDATE run_events SET score_directory=$2::jsonb,inter_score=$3 WHERE id=$1',[e,JSON.stringify(temp),c.inter===true]);
 await tx.query('INSERT INTO event_scoring_groups(event_id,group_id,accepted_at,local_attr,value_map) VALUES($1,$2,now(),$3,$4::jsonb)',[e,gid,...binding]);
 if(c.inter===true){
  await requireAdmin(tx,actor,gid);
  requireValue(Array.isArray(c.invitedGroups)&&c.invitedGroups.length<=50,'Выбери до 50 групп');
  for(const other of new Set(c.invitedGroups)){if(other===gid)continue;requireValue(await one(tx,'SELECT 1 FROM running_groups g WHERE id=$1 AND (NOT private OR EXISTS(SELECT 1 FROM memberships m WHERE m.group_id=g.id AND m.user_id=$2))',[recordId(other),actor]),'Недоступная группа');
   await tx.query('INSERT INTO event_scoring_groups(event_id,group_id) VALUES($1,$2)',[e,other]);await tx.query("INSERT INTO notices(owner_id,kind,title,body,group_id,event_id) SELECT m.user_id,'event.team','Командный забег',r.title,$2,r.id FROM memberships m JOIN run_events r ON r.id=$1 WHERE m.group_id=$2 AND m.is_admin",[e,other]);}
 }
}
export async function acceptEventTeam(tx,actor,c){
 const gid=recordId(c.groupId),eid=recordId(c.id);await requireAdmin(tx,actor,gid);
 const e=await one(tx,"SELECT e.*,g.private,now()<((e.day::text||' '||e.start_clock)::timestamp AT TIME ZONE 'Europe/Moscow') upcoming FROM run_events e JOIN running_groups g ON g.id=e.group_id WHERE e.id=$1 FOR UPDATE OF e",[eid]);requireValue(e?.inter_score,'Командный забег недоступен',404);
 const old=await one(tx,'SELECT accepted_at FROM event_scoring_groups WHERE group_id=$1 AND event_id=$2',[gid,eid]);requireValue(!e.private||old,'Командный забег недоступен',404);if(old?.accepted_at)return;
 requireValue(e.upcoming&&!e.finished_at,'Заявки команд закрыты',409);const b=await bindDirectory(tx,actor,gid,e.score_directory,c.localDirectoryId);
 await tx.query('INSERT INTO event_scoring_groups(event_id,group_id,accepted_at,local_attr,value_map) VALUES($1,$2,now(),$3,$4::jsonb) ON CONFLICT(event_id,group_id) DO UPDATE SET accepted_at=excluded.accepted_at,local_attr=excluded.local_attr,value_map=excluded.value_map',[eid,gid,...b]);
}
export async function eventTeams(tx,viewer,ids){
 if(!ids.length)return new Map();
 const teams=(await tx.query(`SELECT t.event_id,t.group_id AS id,g.name,t.accepted_at IS NOT NULL AS accepted FROM event_scoring_groups t JOIN running_groups g ON g.id=t.group_id
 WHERE t.event_id IN (SELECT jsonb_array_elements_text($1::jsonb)) AND (t.accepted_at IS NOT NULL OR EXISTS(SELECT 1 FROM memberships m WHERE m.user_id=$2 AND m.group_id=g.id AND m.is_admin) OR EXISTS(SELECT 1 FROM run_events e WHERE e.id=t.event_id AND e.author_id=$2)) ORDER BY g.name,t.group_id`,[JSON.stringify(ids),viewer])).rows;
 const data=new Map();for(const t of teams){if(!data.has(t.event_id))data.set(t.event_id,{teams:[],scores:[]});data.get(t.event_id).teams.push({id:t.id,name:t.name,accepted:t.accepted});}
 const results=(await tx.query(`WITH candidates AS (
 SELECT DISTINCT ON (e.id,em.user_id) e.id,em.user_id,b.bucket,e.online_minutes,e.distance_m,em.race_finished_at FROM run_events e JOIN event_members em ON em.event_id=e.id JOIN event_scoring_groups sg ON sg.event_id=e.id AND sg.accepted_at IS NOT NULL JOIN memberships m ON m.user_id=em.user_id AND m.group_id=sg.group_id
 CROSS JOIN LATERAL (SELECT virgin42_directory_bucket(sg.local_attr,sg.value_map,em.user_id,LEAST(now(),(e.day::text||' '||e.start_clock)::timestamp AT TIME ZONE 'Europe/Moscow'),m.joined_at) bucket) b
 WHERE e.id IN(SELECT jsonb_array_elements_text($1::jsonb)) AND b.bucket IS NOT NULL ORDER BY e.id,em.user_id,(sg.group_id=e.group_id) DESC,sg.accepted_at,sg.group_id)
 SELECT c.id,c.bucket->>'id' AS bucket,c.bucket->>'label' AS label,count(DISTINCT c.user_id)::int AS people,
 count(DISTINCT c.user_id) FILTER (WHERE c.race_finished_at IS NOT NULL)::int AS finished,
 coalesce(sum(CASE WHEN c.online_minutes IS NULL THEN t.distance_m WHEN c.race_finished_at IS NOT NULL THEN c.distance_m END),0) AS distance FROM candidates c
 LEFT JOIN trainings t ON c.online_minutes IS NULL AND t.event_id=c.id AND t.owner_id=c.user_id AND t.deleted_at IS NULL GROUP BY c.id,c.bucket ORDER BY distance DESC,label`,[JSON.stringify(ids)])).rows;
 for(const r of results){if(data.has(r.id))data.get(r.id).scores.push({id:r.bucket,name:r.label,people:r.people,distance:Number(r.distance),finished:r.finished})}return data;
}
