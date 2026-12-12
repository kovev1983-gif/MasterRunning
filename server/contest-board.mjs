import {entrants,loadRows,scoreLedger} from './competitions.mjs';
import {visibleContest} from './club-access.mjs';
import {recordId,requireValue} from './validation.mjs';
import {todayInMoscow,validDate} from '../src/domain/analytics.ts';
import {sampleDates} from '../src/domain/cumulative.ts';

async function visible(tx,user,id,today,includeIndividuals=false){
  const c=(await tx.query(`SELECT c.*,c.start_day::text AS start,c.end_day::text AS finish,
    (NOT c.inter_group OR 2<=(SELECT count(*) FROM competing_groups g WHERE g.competition_id=c.id AND g.accepted_at IS NOT NULL)) ready
    FROM group_competitions c WHERE c.id=$1 AND `+visibleContest('c','$2'),[recordId(id),user])).rows[0];
  requireValue(c,'Соревнование не найдено',404);
  const team=!!(c.inter_group||c.shared_directory||c.attribute_id||c.camp_count||c.profile_field||c.directory_company_id);
  const eligible=team || includeIndividuals;
  return {c,team,live:eligible&&c.ready&&!c.cancelled&&!c.archived_at&&c.start<=today&&today<=c.finish,finished:eligible&&c.ready&&!c.cancelled&&c.finish<today};
}
async function sameFinal(db,c,today){
  if(!c.final_rows)return false;
  const rows=(await loadRows(db,[c.id],today,true)).get(c.id);
  const matches=(a,b)=>a.id===b.id&&a.value===b.value&&a.memberIds.length===b.memberIds.length&&[...a.memberIds].sort().join('|')===[...b.memberIds].sort().join('|');
  return rows.length===c.final_rows.length&&rows.every(r=>c.final_rows.some(f=>matches(r,f)));
}
const empty=()=>({distance:0,duration:0,timedDistance:0,runs:0,active:0,size:0});
const advance=(v,r)=>{for(const k of ['distance','duration','timedDistance','runs','active'])v[k]+=Number(r[k]??0)};
function score(v,c){if(c.metric==='participation')return v.size?100*v.active/v.size:0;if(c.metric==='pace')return v.timedDistance?v.duration*1000/v.timedDistance:null;
  const divisor=c.aggregation==='avg_participant'?v.size:c.aggregation==='avg_active'?v.active:1;return divisor?v[c.metric]/divisor:0}
export async function contestAnalytics(db,user,id,today=todayInMoscow()){
  const {c,team,live,finished}=await visible(db,user,id,today,true),result={canFollow:false,following:false,own:null,trend:[],daily:[]};
  if(!live&&!finished)return result;
  if(finished&&!await sameFinal(db,c,today))return {...result,finalOnly:true};
  // A public leaderboard alone does not grant access to personal training dates.
  // Suppress the entire series when some sessions are private. The official
  // standings remain the only source for period totals and forecasts.
  const hidden = new Set();
  if (!team) {
    const permitted = (await db.query(entrants+` SELECT 1 WHERE
      EXISTS(SELECT FROM contests WHERE author_id=$2) OR EXISTS(SELECT FROM entrants WHERE user_id=$2)
      OR EXISTS(SELECT FROM contests c JOIN memberships m ON m.group_id=c.group_id AND m.user_id=$2)`,
      [JSON.stringify([id]),user])).rows.length>0;
    if (!permitted) return {...result,finalOnly:true};
    const blocked=await db.query(entrants+` SELECT DISTINCT e.bucket_id FROM entrants e
      JOIN accounts a ON a.id=e.user_id
      JOIN trainings t ON t.owner_id=e.user_id AND t.day BETWEEN e.start_day AND LEAST(e.end_day,$2::date)
      WHERE e.user_id<>$3 AND (a.hide_map_runs OR t.share_route IS NOT TRUE OR t.import_vendor='strava'
        OR t.deleted_at IS NOT NULL)`,[JSON.stringify([id]),today,user]);
    for(const row of blocked.rows) hidden.add(row.bucket_id);
  }
  const {history,source}=scoreLedger(finished);
  const args=[JSON.stringify([id]),today,user];
  const {rows}=await db.query(entrants+history+`, activity AS (
    SELECT e.bucket_id,e.user_id,t.day,sum(t.distance_m) distance,sum(t.duration_sec) duration,
      sum(t.distance_m) FILTER(WHERE t.duration_sec IS NOT NULL) timed,count(t.id) runs,
      row_number() OVER (PARTITION BY e.user_id ORDER BY t.day) day_number
    FROM entrants e JOIN `+source+` AND t.day BETWEEN e.start_day AND LEAST(e.end_day,$2::date)
    GROUP BY e.bucket_id,e.user_id,t.day),sizes AS (SELECT bucket_id,count(*) size,bool_or(user_id=$3) mine FROM entrants GROUP BY bucket_id)
    SELECT s.bucket_id,s.size,s.mine,a.day::text AS day,sum(a.distance) distance,sum(a.duration) duration,sum(a.timed) "timedDistance",sum(a.runs) runs,
    count(*) FILTER(WHERE a.day_number=1) active,count(a.user_id) daily_active,sum(a.distance) FILTER(WHERE a.user_id=$3) personal_distance,
    sum(a.duration) FILTER(WHERE a.user_id=$3) personal_duration,sum(a.timed) FILTER(WHERE a.user_id=$3) personal_timed,
    sum(a.runs) FILTER(WHERE a.user_id=$3) personal_runs FROM sizes s LEFT JOIN activity a USING(bucket_id)
    GROUP BY s.bucket_id,s.size,s.mine,a.day ORDER BY a.day NULLS FIRST,s.bucket_id`,args);
  const frozenSizes=new Map();
  for(const p of c.participation_roster??[])frozenSizes.set(p.bucket_id,(frozenSizes.get(p.bucket_id)??0)+1);
  const buckets=new Map([...frozenSizes].map(([id,size])=>[id,{...empty(),size}])),days=new Map();
  for(const r of rows){
    if(hidden.has(r.bucket_id))continue;
    if(!buckets.has(r.bucket_id))buckets.set(r.bucket_id,{...empty(),size:Number(r.size)});
    if(r.mine&&!result.own)result.own={distance:0,duration:0,timedDistance:0,runs:0};
    if(result.own&&r.personal_runs){result.own.distance+=Number(r.personal_distance);result.own.duration+=Number(r.personal_duration);result.own.timedDistance+=Number(r.personal_timed);result.own.runs+=Number(r.personal_runs)}
    if(r.day){if(!days.has(r.day))days.set(r.day,[]);days.get(r.day).push(r)}
  }
  const actualDates=[...days.keys()].sort();let pos=0;
  result.daily=actualDates.map(day=>({day,values:Object.fromEntries(days.get(day).map(r=>{
    const v={...empty(),size:frozenSizes.get(r.bucket_id)??Number(r.size)};advance(v,r);v.active=Number(r.daily_active);return [r.bucket_id,score(v,c)];
  }))}));
  for(const day of sampleDates(c.start,today<c.finish?today:c.finish)){
    while(pos<actualDates.length&&actualDates[pos]<=day){for(const r of days.get(actualDates[pos++]))advance(buckets.get(r.bucket_id),r)}
    result.trend.push({day,values:Object.fromEntries([...buckets].map(([k,v])=>[k,score(v,c)]))});
  }
  result.canFollow=team&&live&&!!result.own&&c.challenge_mode==='classic';
  if(result.canFollow)result.following=!!(await db.query('SELECT 1 FROM contest_lead_follows WHERE competition_id=$1 AND user_id=$2',[id,user])).rows.length;
  return result;
}

// Names and contest totals only. Workout records, account identifiers and routes never leave this endpoint.
export async function contestContributions(db,user,id,team,day,today=todayInMoscow(),oneDay=false){
  const {c,live,finished}=await visible(db,user,id,today);
  requireValue(typeof team==='string'&&team.length>0&&team.length<=160,'Выбери команду');
  requireValue(typeof day==='string'&&validDate(day)&&day>=c.start&&day<=c.finish&&day<=today,'Выбери дату зачёта');
  requireValue(live||finished,'Зачёт сейчас недоступен',409);
  const access=(await db.query(entrants+` SELECT 1 WHERE EXISTS(SELECT FROM contests WHERE author_id=$2)
    OR EXISTS(SELECT FROM entrants WHERE user_id=$2) OR EXISTS(SELECT FROM contests c JOIN memberships m ON m.user_id=$2
      WHERE m.group_id=c.group_id OR EXISTS(SELECT FROM competing_groups g WHERE g.competition_id=c.id AND g.group_id=m.group_id AND g.accepted_at IS NOT NULL))`,[JSON.stringify([id]),user])).rows.length>0;
  if(!access)return {access:false,rows:[]};
  if(finished&&!await sameFinal(db,c,today))return {access:true,finalOnly:true,rows:[]};
  const {history,source}=scoreLedger(finished);
  const {rows}=await db.query(entrants+history+` SELECT a.name,e.user_id=$4 AS mine,
    coalesce(sum(t.distance_m),0) distance,coalesce(sum(t.duration_sec),0) duration,
    coalesce(sum(t.distance_m) FILTER(WHERE t.duration_sec IS NOT NULL),0) AS timed,count(t.id) runs
    FROM entrants e JOIN accounts a ON a.id=e.user_id JOIN `+source+` AND t.day BETWEEN e.start_day AND LEAST(e.end_day,$2::date)
    WHERE e.bucket_id=$3 AND (NOT $5::boolean OR t.day=$2::date) GROUP BY a.name,e.user_id ORDER BY a.name,e.user_id`,[JSON.stringify([id]),day,team,user,oneDay]);
  const items=rows.map(r=>({name:r.name,mine:r.mine,weight:c.metric==='participation'?1:Number(c.metric==='pace'?r.timed:r[c.metric]),
    value:c.metric==='participation'?100/(c.participation_roster?.filter(p=>p.bucket_id===team).length||rows.length||1):c.metric==='pace'?(Number(r.timed)>0?Number(r.duration)*1000/Number(r.timed):null):Number(r[c.metric])}))
    .filter(r=>r.weight>0).sort((a,b)=>b.weight-a.weight||a.name.localeCompare(b.name,'ru'));
  return {access:true,rows:items};
}
function leading(rows,user){const r=rows.find(r=>r.memberIds.includes(user));return {entered:!!r,leading:!!r&&r.active>0&&r.value>0&&r.rank===1&&rows.filter(v=>v.rank===1&&v.value!=null).length===1&&rows.length>=2}}
export async function followLead(db,user,id,enabled,today=todayInMoscow()){
  requireValue(typeof enabled==='boolean','Выбери настройку уведомлений');
  return db.transaction(async tx=>{const {c,live}=await visible(tx,user,id,today);
    if(!enabled){await tx.query('DELETE FROM contest_lead_follows WHERE competition_id=$1 AND user_id=$2',[id,user]);return {following:false}}
    requireValue(live&&c.challenge_mode==='classic','Подписка доступна во время командного зачёта',409);
    const status=leading((await loadRows(tx,[id],today,false)).get(id),user);
    requireValue(status.entered,'Подписка доступна участникам',403);
    await tx.query('INSERT INTO contest_lead_follows(competition_id,user_id,was_leading) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',[id,user,status.leading]);return {following:true};
  });
}
export async function contestLeadAlerts(db,today=todayInMoscow()){
  await db.transaction(async tx=>{
    const {rows:subs}=await tx.query(`SELECT f.*,c.title,c.group_id FROM contest_lead_follows f JOIN group_competitions c ON c.id=f.competition_id
      WHERE NOT c.cancelled AND c.archived_at IS NULL AND $1::date BETWEEN c.start_day AND c.end_day AND c.challenge_mode='classic' AND
      (NOT c.inter_group OR 2<=(SELECT count(*) FROM competing_groups g WHERE g.competition_id=c.id AND g.accepted_at IS NOT NULL)) AND `+visibleContest('c','f.user_id')+' ORDER BY f.competition_id,f.user_id FOR UPDATE OF f SKIP LOCKED',[today]);
    const results=await loadRows(tx,[...new Set(subs.map(s=>s.competition_id))],today,false);
    for(const s of subs){const {entered,leading:now}=leading(results.get(s.competition_id),s.user_id);
      if(!entered){await tx.query('DELETE FROM contest_lead_follows WHERE competition_id=$1 AND user_id=$2',[s.competition_id,s.user_id]);continue}
      if(now===s.was_leading)continue;
      await tx.query('UPDATE contest_lead_follows SET was_leading=$3 WHERE competition_id=$1 AND user_id=$2',[s.competition_id,s.user_id,now]);
      if(now)await tx.query("INSERT INTO notices(owner_id,kind,title,body,group_id) VALUES($1,'contest.lead','Твоя команда вышла вперёд',$2,$3)",[s.user_id,s.title,s.group_id]);
    }
  });
}
