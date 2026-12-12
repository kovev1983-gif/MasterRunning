import {addDays, validDate, todayInMoscow} from '../src/domain/analytics.ts';
import {calendarFeed, verifiedDates} from './race-calendar.mjs';
import {integer, recordId, requireValue, string} from './validation.mjs';

const first = async (db, sql, params) => (await db.query(sql,params)).rows[0];
function validDay(day) {
  return typeof day==='string' && validDate(day) && day>='1900-01-01' && day<='2199-12-31';
}

// Keep the original saved edition available after it drops out of the upcoming public feed.
async function savedRaces(db,owner) {
  const {rows}=await db.query(`SELECT p.race_id,p.aliases,p.personal_distance_m,p.participation_day::text AS chosen_day,e.details
    FROM calendar_participation p JOIN external_races e ON e.id=p.race_id
    WHERE p.owner_id=$1 AND e.details IS NOT NULL ORDER BY e.day,p.race_id`,[owner]);
  if(!rows.length)return [];
  const lookup=new Map();
  for(const r of (await calendarFeed(db)).items) for(const id of r.sourceIds??[r.id]) lookup.set(id,r);
  const seen=new Set(),results=[];
  for(const s of rows) {
    const ids=[s.race_id,...s.aliases],match=ids.map(id=>lookup.get(id)).find(Boolean);
    const r=match??verifiedDates(s.details),aliases=[...ids,...(r.sourceIds??[]),r.id];
    if(aliases.some(id=>seen.has(id)))continue;
    aliases.forEach(id=>seen.add(id));
    const chosenDay=s.chosen_day>=r.day&&s.chosen_day<=(r.endDate||r.day)?s.chosen_day:null;
    results.push({...r,savedId:s.race_id,unconfirmed:!match&&r.day>=todayInMoscow(),
      chosenDay,chosenM:chosenDay&&r.distances.includes(s.personal_distance_m)?s.personal_distance_m:null});
  }
  return results;
}

export async function readPersonalMonth(db,owner,month) {
  requireValue(typeof month==='string' && validDay(month+'-01'),'Проверь месяц');
  const start=month+'-01',end=addDays(addDays(start,32).slice(0,7)+'-01',-1);
  const {rows:personal}=await db.query(`SELECT p.id,p.day::text AS date,p.title,p.start_clock AS time,
    p.distance_m AS "distanceM",p.version,t.id AS "trainingId"
    FROM personal_run_plans p LEFT JOIN trainings t ON t.id=p.training_id AND t.owner_id=p.owner_id
    AND t.day=p.day AND t.deleted_at IS NULL WHERE p.owner_id=$1 AND p.day BETWEEN $2 AND $3
    ORDER BY p.day,p.start_clock NULLS LAST,p.id`,[owner,start,end]);
  const plan=await first(db,'SELECT template,start_day::text AS start,done FROM running_plans WHERE owner_id=$1',[owner]);
  const races=(await savedRaces(db,owner)).filter(r=>r.day<=end&&(r.endDate||r.day)>=start);
  return {personal,plan:plan??null,races};
}

export async function writePersonalMonth(tx,owner,c) {
  const id=recordId(c.id);
  if(c.action==='race-distance') {
    const r=(await savedRaces(tx,owner)).find(r=>r.savedId===id);
    requireValue(r,'Старт не отмечен в твоём календаре',404);
    if(c.date!==null)requireValue(validDay(c.date)&&c.date>=r.day&&c.date<=(r.endDate||r.day),'Выбери день старта');
    if(c.distanceM!==null)requireValue(c.date&&Number.isSafeInteger(c.distanceM)&&r.distances.includes(c.distanceM),'Выбери дистанцию организатора');
    await tx.query('UPDATE calendar_participation SET participation_day=$3,personal_distance_m=$4 WHERE owner_id=$1 AND race_id=$2',[owner,id,c.date,c.distanceM]);
    return {ok:true};
  }
  requireValue(['save','remove','link'].includes(c.action),'Неизвестная команда календаря');
  const version=integer(c.version,0,2147483646,'Проверь версию записи');
  const current=await first(tx,'SELECT day::text AS date,version FROM personal_run_plans WHERE owner_id=$1 AND id=$2 FOR UPDATE',[owner,id]);
  if(!current && (version||c.action!=='save'))requireValue(false,'Плановая пробежка недоступна',404);
  requireValue(version===(current?.version??0),'Запись изменилась, открой её снова',409);
  if(c.action==='remove')await tx.query('DELETE FROM personal_run_plans WHERE owner_id=$1 AND id=$2',[owner,id]);
  if(c.action==='link') {
    const training=c.trainingId===null?null:recordId(c.trainingId);
    if(training) {
      requireValue(await first(tx,'SELECT 1 FROM trainings WHERE owner_id=$1 AND id=$2 AND day=$3 AND deleted_at IS NULL FOR UPDATE',[owner,training,current.date]),'Выбери свою пробежку за этот день');
      // An edited or restored journal entry may no longer match its previous plan date.
      await tx.query('UPDATE personal_run_plans SET training_id=NULL,version=version+1 WHERE owner_id=$1 AND training_id=$2 AND day<>$3',[owner,training,current.date]);
      requireValue(!await first(tx,'SELECT 1 FROM personal_run_plans WHERE owner_id=$1 AND training_id=$2 AND id<>$3',[owner,training,id]),'Пробежка уже связана с другим планом',409);
    }
    await tx.query('UPDATE personal_run_plans SET training_id=$3,version=version+1 WHERE owner_id=$1 AND id=$2',[owner,id,training]);
  }
  if(c.action==='save') {
    requireValue(validDay(c.date),'Проверь дату пробежки');
    const title=string(c.title,80,'Укажи название до 80 символов');
    const km=c.distanceM===null?null:integer(c.distanceM,1,1000000,'Дистанция от 1 м до 1000 км');
    const time=c.time||null;
    requireValue(time===null||typeof time==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(time),'Проверь время');
    if(current)await tx.query(`UPDATE personal_run_plans SET title=$3,day=$4,start_clock=$5,distance_m=$6,
      training_id=CASE WHEN day=$4 THEN training_id END,version=version+1 WHERE owner_id=$1 AND id=$2`,[owner,id,title,c.date,time,km]);
    else {
      const made=await first(tx,'INSERT INTO personal_run_plans(owner_id,id,title,day,start_clock,distance_m) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING RETURNING id',[owner,id,title,c.date,time,km]);
      requireValue(made,'Запись уже существует, обнови календарь',409);
    }
  }
  return {ok:true};
}
