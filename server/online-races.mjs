import {eventJoins, eventVisibility} from './event-access.mjs';
import {eventTeams} from './shared-directories.mjs';
import {recordId, requireValue} from './validation.mjs';

const millis = value => value == null ? null : new Date(value).getTime();
const instant = "(e.day + e.start_clock::time) AT TIME ZONE 'Europe/Moscow'";

async function header(tx, viewer, id, lock) {
  const {rows:[e]} = await tx.query(`SELECT e.id,e.online_minutes,e.distance_m,e.published_at,e.score_directory,
    ${instant} AS start,e.finished_at,mine.joined_at,mine.race_started_at,mine.race_finished_at,mine.race_withdrawn,mine.race_training_id
    ${eventJoins} WHERE e.id=$2 AND e.online_minutes IS NOT NULL AND ${eventVisibility} ${lock ? 'FOR UPDATE OF e' : ''}`,[viewer,recordId(id)]);
  requireValue(e,'Онлайн-забег недоступен',404);
  const start = millis(e.start);
  return {...e, start, end: Math.min(start + e.online_minutes*60000, millis(e.finished_at) ?? Infinity)};
}

// Watches record whole seconds. Allow a small GPS overrun and use the whole recorded time.
async function recordings(tx, viewer, e, now, id=null) {
  if (!e.joined_at || e.published_at || now < e.start || e.race_training_id) return [];
  const {rows} = await tx.query(`SELECT id,import_start,import_distance_m,duration_sec FROM trainings
    WHERE owner_id=$1 AND deleted_at IS NULL AND (event_id IS NULL OR event_id=$2)
      AND import_start >= $3 AND import_start+duration_sec <= $4 AND duration_sec>0
      AND import_distance_m BETWEEN $5 AND $6 AND ($7::text IS NULL OR id=$7)
    ORDER BY import_start,id LIMIT 30`,[viewer,e.id,Math.floor(Math.max(e.start,millis(e.joined_at))/1000),
      Math.floor(Math.min(e.end,now)/1000),e.distance_m,e.distance_m+Math.max(50,Math.round(e.distance_m*0.01)),id]);
  return rows.map(t=>({id:t.id,startedAt:Number(t.import_start)*1000,distanceM:t.import_distance_m,seconds:t.duration_sec}));
}

async function change(tx, viewer, e, now, command) {
  requireValue(e.joined_at,'Сначала присоединись к забегу',403);
  const action = command.action, before = now < e.start, open = !before && now < e.end;
  const start = millis(e.race_started_at);
  if (action === 'training') {
    const id = recordId(command.trainingId);
    if (id === e.race_training_id) return;
    const [t] = await recordings(tx,viewer,e,now,id);
    requireValue(t,'Выбери одну подходящую запись за время забега до публикации итогов',409);
    await tx.query(`UPDATE event_members SET race_started_at=to_timestamp($3),race_finished_at=to_timestamp($4),
      race_training_id=$5,race_withdrawn=false WHERE event_id=$1 AND user_id=$2`,[e.id,viewer,t.startedAt/1000,t.startedAt/1000+t.seconds,t.id]);
    return;
  }
  if (action === 'finish' && e.race_finished_at || action === 'withdraw' && e.race_withdrawn) return;
  requireValue(!e.race_finished_at && !e.race_withdrawn && !e.published_at,'Результат уже сохранён',409);
  let update;
  switch (action) {
    case 'ready':
      if (start === e.start) return;
      requireValue(before, 'Общий старт уже состоялся',409);
      update = 'race_started_at=to_timestamp($3)';
      break;
    case 'unready':
      requireValue(before,'Забег уже начался',409);
      update = 'race_started_at=NULL';
      break;
    case 'start':
      requireValue(open,'Старт доступен в отведённое для забега время',409);
      if (start !== null) return;
      update = 'race_started_at=to_timestamp($3)';
      break;
    case 'finish':
    case 'withdraw':
      requireValue(open && start !== null && now >= start,'Сначала выйди на старт',409);
      if (action === 'finish') requireValue(now-start >= 1000,'Секундомер только запущен',409);
      update = action === 'finish' ? 'race_finished_at=to_timestamp($3)' : 'race_withdrawn=true';
      break;
    default: requireValue(false,'Неизвестное действие забега');
  }
  const params = [e.id,viewer];
  if (update.includes('$3')) params.push((action === 'ready' ? e.start : now)/1000);
  await tx.query('UPDATE event_members SET '+update+' WHERE event_id=$1 AND user_id=$2',params);
}

export async function onlineRace(db, viewer, id, command=null) {
  return db.transaction(async tx => {
    let e = await header(tx,viewer,id,command!==null);
    // Sample after obtaining the event lock so queued requests use the actual transition time.
    const now = Date.now();
    if (command !== null) {
      await change(tx,viewer,e,now,command);
      e = await header(tx,viewer,id,false);
    }
    const {rows} = await tx.query(`SELECT m.user_id,a.name,m.race_started_at,m.race_finished_at,
      m.race_withdrawn,m.race_training_id IS NOT NULL AS recorded FROM event_members m
      JOIN accounts a ON m.user_id=a.id WHERE m.event_id=$1 ORDER BY m.joined_at,m.user_id`,[id]);
    const runners = rows.map(r=>({id:r.user_id,self:r.user_id===viewer,name:r.name,
      startedAt:millis(r.race_started_at),finishedAt:millis(r.race_finished_at),
      withdrawn:r.race_withdrawn,fromTraining:r.recorded}));
    const teams = [];
    if (e.score_directory) {
      const scores=(await eventTeams(tx,viewer,[id])).get(id)?.scores ?? [];
      for (const opt of e.score_directory.options) {
        const score=scores.find(row=>row.id===opt.id);
        teams.push({name:opt.label,people:score?.people??0,finished:score?.finished??0});
      }
    }
    const choices=await recordings(tx,viewer,e,now);
    return {serverNow:Date.now(),startsAt:e.start,endsAt:e.end,published:!!e.published_at,runners,teams,choices};
  });
}
