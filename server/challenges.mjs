import {requireAdmin} from './competitions.mjs';
import {integer,string,requireValue,choice,recordId} from './validation.mjs';
import {validDate,todayInMoscow,addDays} from '../src/domain/analytics.ts';
const one=async(d,q,p)=>(await d.query(q,p)).rows[0];
export async function challengeChange(tx,actor,c,today=todayInMoscow()){
 const id=recordId(c.id);
 if(c.type==='challenge.create'){
  const gid=recordId(c.groupId);await requireAdmin(tx,actor,gid);
  requireValue(validDate(c.start)&&validDate(c.end)&&c.start>=today&&c.end>=c.start&&c.end<=addDays(c.start,365),'Выбери период до одного года с сегодняшнего или будущего дня');
  const metric=choice(c.metric,['distance','runs','duration'],'Выбери показатель'),target=integer(c.target,1,{distance:10000000,runs:1000,duration:10000000}[metric],'Проверь цель');
  await tx.query('INSERT INTO group_challenges(id,group_id,author_id,title,metric,target,badge,start_day,end_day) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)',[id,gid,actor,string(c.title,80,'Укажи тему задания'),metric,target,choice(c.badge,['summit','bolt','medal','fire'],'Выбери награду'),c.start,c.end]);return;
 }
 const v=await one(tx,'SELECT c.group_id,c.end_day::text AS end FROM group_challenges c JOIN memberships m ON m.group_id=c.group_id AND m.user_id=$2 WHERE c.id=$1 FOR SHARE OF c,m',[id,actor]);requireValue(v,'Задание недоступно',404);requireValue(v.end>=today,'Задание уже завершилось',409);
 requireValue(typeof c.join==='boolean','Укажи выбор');
 if(c.join)await tx.query('INSERT INTO group_challenge_entries(challenge_id,user_id,joined_day) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',[id,actor,today]);
 else await tx.query('DELETE FROM group_challenge_entries WHERE challenge_id=$1 AND user_id=$2',[id,actor]);
}
export async function groupChallenges(db,actor,gid,params=new URLSearchParams(),today=todayInMoscow()){
 gid=recordId(gid);requireValue(await one(db,'SELECT 1 FROM memberships WHERE group_id=$1 AND user_id=$2',[gid,actor]),'Задания доступны участникам группы',403);
 const past=params.get('past')==='1',p=params.get('page')??'0';requireValue(/^\d{1,5}$/.test(p),'Проверь страницу');
 const rows=(await db.query(`WITH chosen AS (
 SELECT c.* FROM group_challenges c WHERE c.group_id=$1 AND (c.end_day<$2::date)=$3 ORDER BY CASE WHEN NOT $3 THEN c.end_day END ASC,CASE WHEN $3 THEN c.end_day END DESC,c.id LIMIT 13 OFFSET $4)
 SELECT c.id,c.title,c.metric,c.target,c.badge,c.start_day::text AS start,c.end_day::text AS end,e.user_id AS who,a.name,
 CASE WHEN e.user_id IS NULL THEN NULL ELSE (SELECT CASE c.metric WHEN 'distance' THEN coalesce(sum(t.distance_m),0) WHEN 'duration' THEN coalesce(sum(t.duration_sec),0) ELSE count(t.id) END FROM trainings t WHERE t.owner_id=e.user_id AND t.deleted_at IS NULL AND t.day BETWEEN greatest(c.start_day,e.joined_day) AND least(c.end_day,$2::date)) END AS actual
 FROM chosen c LEFT JOIN (group_challenge_entries e JOIN memberships m ON m.user_id=e.user_id AND m.group_id=$1 AND e.joined_day >= (m.joined_at AT TIME ZONE 'Europe/Moscow')::date JOIN accounts a ON a.id=e.user_id) ON e.challenge_id=c.id ORDER BY CASE WHEN NOT $3 THEN c.end_day END ASC,CASE WHEN $3 THEN c.end_day END DESC,c.id,a.name,e.user_id`,[gid,today,past,Number(p)*12])).rows;
 const result=new Map();for(const r of rows){let item=result.get(r.id);if(!item){const {who,name,actual,...info}=r;item={...info,joined:false,mine:0,participants:0,finished:0,earners:[]};result.set(r.id,item);}
 if(r.who){const v=Number(r.actual);item.participants++;if(r.who===actor){item.joined=true;item.mine=v;}if(v>=r.target){item.finished++;if(item.earners.length<5)item.earners.push(r.name);}}}
 return {items:[...result.values()].slice(0,12),more:result.size>12};
}
