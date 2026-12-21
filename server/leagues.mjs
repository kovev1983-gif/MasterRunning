import { assignLeagueDivisions, followingLeagueMonth, leagueMonth, leagueMonthEnd } from '../src/domain/league.ts';
import { rankRows, todayInMoscow, validDate } from '../src/domain/analytics.ts';
import { requireAdmin, scoreLedger } from './competitions.mjs';
import { choice, integer, recordId, requireValue, string, token } from './validation.mjs';

const one=async(tx,sql,args)=>(await tx.query(sql,args)).rows[0];
const leagueColumns=`l.id,l.host_group_id,l.author_id,l.name,l.description,l.private,l.invite_code,l.aggregation,
  l.division_count,l.start_month::text AS start_month`;
const selectLeague=`SELECT ${leagueColumns} FROM running_leagues l WHERE l.id=$1 FOR UPDATE OF l`;

function summary(row) {
  return {id:row.id,name:row.name,description:row.description,hostGroupId:row.host_group_id,hostName:row.host_name,
    private:row.private,aggregation:row.aggregation,divisionCount:row.division_count,startMonth:row.start_month,
    manager:row.manager,canView:!row.private||row.member||row.manager,enrolled:row.enrolled,
    ...(row.manager?{inviteCode:row.invite_code}:{})};
}

async function visibleLeagues(tx,owner,today,invite=null,id=null) {
  const {rows}=await tx.query(`WITH mine AS (SELECT group_id,is_admin FROM memberships WHERE user_id=$1),
    visible AS (SELECT ${leagueColumns},g.name host_name,
      EXISTS(SELECT 1 FROM mine WHERE group_id=l.host_group_id AND is_admin) AS manager,
      EXISTS(SELECT 1 FROM league_enrollments e JOIN mine m USING(group_id) WHERE e.league_id=l.id AND (e.until_month IS NULL OR e.until_month>$2::date)) AS member,
      coalesce((SELECT jsonb_agg(jsonb_build_object('groupId',e.group_id,'fromMonth',e.from_month::text,'untilMonth',e.until_month::text) ORDER BY e.from_month)
        FROM league_enrollments e JOIN mine m USING(group_id) WHERE e.league_id=l.id AND (e.until_month IS NULL OR e.until_month>$2::date)),'[]'::jsonb) AS enrolled
      FROM running_leagues l JOIN running_groups g ON g.id=l.host_group_id WHERE ($4::text IS NULL OR l.id=$4))
    SELECT * FROM visible WHERE NOT private OR manager OR member OR invite_code=$3
    ORDER BY (invite_code=$3) DESC NULLS LAST,member DESC,manager DESC,name,id`,[owner,leagueMonth(today),invite,id]);
  return rows;
}

export async function listLeagues(db,owner,params,today=todayInMoscow()) {
  const invite=params.get('invite')||null;
  if(invite)recordId(invite);
  return (await visibleLeagues(db,owner,today,invite)).map(summary);
}

async function enrollments(tx,id,month) {
  return (await tx.query(`SELECT e.group_id,e.from_month::text,e.joined_day::text,e.joined_at::text,g.name
    FROM league_enrollments e JOIN running_groups g ON g.id=e.group_id
    WHERE e.league_id=$1 AND e.from_month<=$2::date AND (e.until_month IS NULL OR e.until_month>$2::date)
    ORDER BY e.joined_at,e.group_id`,[id,month])).rows;
}

async function insertTeam(tx,league,month,entry,division,first) {
  const joined=first?entry.joined_at:null;
  // Freeze a runner in just one club, preferring the earliest league enrolment.
  const {rows}=await tx.query(`SELECT DISTINCT h.user_id FROM league_membership_history h
    WHERE h.group_id=$3 AND h.joined_at<=coalesce($4::timestamptz,($2::date::timestamp AT TIME ZONE 'Europe/Moscow'))
    AND (h.left_at IS NULL OR h.left_at>coalesce($4::timestamptz,($2::date::timestamp AT TIME ZONE 'Europe/Moscow')))
    AND NOT EXISTS(SELECT 1 FROM league_season_teams t WHERE t.league_id=$1 AND t.season_month=$2 AND h.user_id=ANY(t.member_ids))
    ORDER BY h.user_id`,[league.id,month,entry.group_id,joined]);
  await tx.query(`INSERT INTO league_season_teams(league_id,season_month,group_id,name,division,member_ids,score_from)
    VALUES($1,$2,$3,$4,$5,$6::text[],$7) ON CONFLICT DO NOTHING`,[league.id,month,entry.group_id,entry.name,division,rows.map(r=>r.user_id),first?entry.joined_day:month]);
}

async function createSeason(tx,league,month,previous) {
  const participants=await enrollments(tx,league.id,month);
  const first=month===league.start_month;
  const start=first?(participants[0]?.joined_day??month):month;
  await tx.query('INSERT INTO league_seasons(league_id,season_month,start_day,end_day) VALUES($1,$2,$3,$4)',[league.id,month,start,leagueMonthEnd(month)]);
  const divisions=assignLeagueDivisions(participants.map(p=>p.group_id),previous,league.division_count);
  for(const entry of participants)await insertTeam(tx,league,month,entry,divisions.get(entry.group_id)??1,first);
}

async function seasonRows(tx,league,month,today,finished=false) {
  const teams=(await tx.query(`SELECT t.*,t.score_from::text AS score_day,p.division AS last_division
    FROM league_season_teams t LEFT JOIN league_season_teams p ON p.league_id=t.league_id AND p.group_id=t.group_id AND p.season_month=(t.season_month-interval '1 month')::date
    WHERE t.league_id=$1 AND t.season_month=$2 ORDER BY t.division,t.name,t.group_id`,[league.id,month])).rows;
  if(!teams.length)return [];
  const stored=teams.every(t=>t.final_distance_m!=null&&t.final_active!=null&&t.final_rank!=null);
  let totals=new Map();
  if(!stored){
    const {history,source}=scoreLedger(finished);
    const {rows}=await tx.query(`WITH entrants AS (
      SELECT t.league_id AS cid,t.group_id,p.user_id,t.score_from AS start_day,s.end_day
      FROM league_season_teams t JOIN league_seasons s USING(league_id,season_month)
      CROSS JOIN LATERAL unnest(t.member_ids) p(user_id) WHERE t.league_id=$1 AND t.season_month=$2)
      ${history} SELECT e.group_id,coalesce(sum(t.distance_m),0) distance,count(DISTINCT e.user_id) FILTER(WHERE t.id IS NOT NULL)::int AS active
      FROM entrants e LEFT JOIN ${source} AND t.day BETWEEN e.start_day AND LEAST(e.end_day,$3::date)
      AND NOT EXISTS(SELECT 1 FROM trainings origin WHERE origin.id=t.id AND origin.import_vendor='strava') GROUP BY e.group_id`,[league.id,month,today]);
    totals=new Map(rows.map(r=>[r.group_id,r]));
  }
  const rows=teams.map(t=>{
    const distanceM=Number(stored?t.final_distance_m:totals.get(t.group_id)?.distance??0);
    const members=t.member_ids.length,active=Number(stored?t.final_active:totals.get(t.group_id)?.active??0);
    return {groupId:t.group_id,name:t.name,division:t.division,rank:stored?t.final_rank:0,distanceM,members,active,
      score:league.aggregation==='sum'?distanceM:members?distanceM/members:0,scoreFrom:t.score_day,
      movement:t.last_division==null?null:t.last_division-t.division};
  });
  const ranked=[];
  for(let division=1;division<=league.division_count;division++){
    const group=rows.filter(r=>r.division===division);
    if(stored)ranked.push(...group.sort((a,b)=>a.rank-b.rank||a.name.localeCompare(b.name)));
    else {
      const standings=rankRows(group.map(r=>({id:r.groupId,name:r.name,value:r.score,memberIds:[]})),'distance');
      for(const s of standings)ranked.push({...group.find(r=>r.groupId===s.id),rank:s.rank});
    }
  }
  return ranked;
}

async function advanceLeague(tx,league,today) {
  let recent=await one(tx,`SELECT season_month::text AS month,end_day::text AS end,finalized_at FROM league_seasons
    WHERE league_id=$1 ORDER BY season_month DESC LIMIT 1`,[league.id]);
  if(!recent){await createSeason(tx,league,league.start_month,[]);recent={month:league.start_month,end:leagueMonthEnd(league.start_month),finalized_at:null};}
  while(recent.end<today){
    const rows=await seasonRows(tx,league,recent.month,recent.end,true);
    if(!recent.finalized_at){
      for(const row of rows)await tx.query(`UPDATE league_season_teams SET final_distance_m=$4,final_active=$5,final_rank=$6 WHERE league_id=$1 AND season_month=$2 AND group_id=$3`,[league.id,recent.month,row.groupId,row.distanceM,row.active,row.rank]);
      await tx.query('UPDATE league_seasons SET finalized_at=clock_timestamp() WHERE league_id=$1 AND season_month=$2',[league.id,recent.month]);
    }
    const month=followingLeagueMonth(recent.month);
    await createSeason(tx,league,month,rows);
    recent={month,end:leagueMonthEnd(month),finalized_at:null};
  }
}

export async function leagueDetails(db,owner,id,params,today=todayInMoscow()) {
  id=recordId(id);
  const invite=params.get('invite')||null,requested=params.get('month');
  if(invite)recordId(invite);
  requireValue(!requested||(validDate(requested)&&requested===leagueMonth(requested)&&requested<=leagueMonth(today)),'Проверь месяц сезона');
  return db.transaction(async tx=>{
    const visible=(await visibleLeagues(tx,owner,today,invite,id))[0];
    requireValue(visible,'Лига недоступна',404);
    const info=summary(visible);
    if(!info.canView)return {...info,seasons:[],season:null,teams:[]};
    const league=await one(tx,selectLeague,[id]);
    await advanceLeague(tx,league,today);
    const seasons=(await tx.query(`SELECT season_month::text AS month,start_day::text AS start,end_day::text AS end,(finalized_at IS NOT NULL) AS finished
      FROM league_seasons WHERE league_id=$1 ORDER BY season_month DESC`,[id])).rows;
    const season=seasons.find(s=>s.month===requested)??seasons[0]??null;
    return {...info,seasons,season,teams:season?await seasonRows(tx,league,season.month,today,season.finished):[]};
  });
}

export async function createLeague(db,owner,body,today=todayInMoscow()) {
  const id=recordId(body?.id),groupId=recordId(body.groupId),name=string(body.name,90,'Укажи название лиги');
  const description=string(body.description,600,'Проверь описание',true),divisionCount=integer(body.divisionCount,1,3,'Выбери число дивизионов');
  const aggregation=choice(body.aggregation,['sum','avg_participant'],'Выбери правила зачёта'),month=leagueMonth(today);
  return db.transaction(async tx=>{
    await requireAdmin(tx,owner,groupId);
    const group=await one(tx,'SELECT private FROM running_groups WHERE id=$1',[groupId]);
    requireValue(group,'Группа недоступна',404);
    const existing=await one(tx,selectLeague,[id]);
    if(existing){requireValue(existing.author_id===owner&&existing.host_group_id===groupId,'Лига уже существует',409);return {id};}
    await tx.query(`INSERT INTO running_leagues(id,host_group_id,author_id,name,description,private,invite_code,aggregation,division_count,start_month)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,[id,groupId,owner,name,description,group.private||body.private===true,token(),aggregation,divisionCount,month]);
    await tx.query('INSERT INTO league_enrollments(league_id,group_id,from_month,joined_day) VALUES($1,$2,$3,$4)',[id,groupId,month,today]);
    await advanceLeague(tx,await one(tx,selectLeague,[id]),today);
    return {id};
  });
}

export async function changeLeagueEnrollment(db,owner,id,body,today=todayInMoscow()) {
  id=recordId(id);
  const groupId=recordId(body?.groupId),action=choice(body.action,['join','leave'],'Выбери действие');
  const month=leagueMonth(today),next=followingLeagueMonth(month);
  return db.transaction(async tx=>{
    await requireAdmin(tx,owner,groupId);
    const visible=(await visibleLeagues(tx,owner,today,body.invite?recordId(body.invite):null,id))[0];
    requireValue(visible,'Лига недоступна',404);
    const league=await one(tx,selectLeague,[id]);
    await advanceLeague(tx,league,today);
    const group=await one(tx,'SELECT private,name FROM running_groups WHERE id=$1',[groupId]);
    const existing=await one(tx,`SELECT from_month::text,until_month::text FROM league_enrollments WHERE league_id=$1 AND group_id=$2
      AND (until_month IS NULL OR until_month>=$3::date) ORDER BY from_month DESC LIMIT 1 FOR UPDATE`,[id,groupId,next]);
    if(action==='leave'){
      requireValue(league.host_group_id!==groupId,'Группа-организатор ведёт лигу',409);
      if(existing?.from_month===next)await tx.query('DELETE FROM league_enrollments WHERE league_id=$1 AND group_id=$2 AND from_month=$3',[id,groupId,next]);
      else if(existing&&!existing.until_month)await tx.query('UPDATE league_enrollments SET until_month=$4 WHERE league_id=$1 AND group_id=$2 AND from_month=$3',[id,groupId,existing.from_month,next]);
      return {id};
    }
    requireValue(league.private||!group.private,'Закрытая группа может вступить в закрытую лигу',403);
    if(existing){
      if(existing.until_month)await tx.query('UPDATE league_enrollments SET until_month=NULL WHERE league_id=$1 AND group_id=$2 AND from_month=$3',[id,groupId,existing.from_month]);
      return {id};
    }
    const first=month===league.start_month,from=first?month:next;
    const entry=await one(tx,`INSERT INTO league_enrollments(league_id,group_id,from_month,joined_day) VALUES($1,$2,$3,$4)
      RETURNING group_id,joined_day::text,joined_at::text`,[id,groupId,from,today]);
    if(first)await insertTeam(tx,league,month,{...entry,name:group.name},1,true);
    return {id};
  });
}

export async function finalizeLeagues(db,today=todayInMoscow()) {
  const {rows}=await db.query('SELECT DISTINCT league_id FROM league_seasons WHERE end_day<$1::date AND finalized_at IS NULL',[today]);
  for(const {league_id} of rows)await db.transaction(async tx=>{
    const league=await one(tx,selectLeague,[league_id]);
    if(league)await advanceLeague(tx,league,today);
  });
}
