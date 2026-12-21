import { feedReactions } from '../src/domain/club-feed.ts';
import { validDate } from '../src/domain/analytics.ts';
import { shortTrack } from '../src/domain/tracks.ts';
import { choice, recordId, requireValue } from './validation.mjs';
import { photoValue } from './profile.mjs';
import { createHash } from 'node:crypto';

// A club feed exposes only activities that can also appear on that club's map.
const shared = `t.deleted_at IS NULL AND t.share_route AND NOT a.hide_map_runs AND t.import_vendor IS DISTINCT FROM 'strava'`;
const eligible = `FROM trainings t JOIN accounts a ON a.id=t.owner_id
  JOIN memberships m ON m.group_id=$1 AND m.user_id=t.owner_id WHERE ${shared}`;
const photoPath=(group,id,hash)=>'api/club-feed-photos/'+group+'/'+id+'?v='+hash;

async function clubMember(tx, owner, group) {
  requireValue((await tx.query('SELECT 1 FROM memberships WHERE group_id=$1 AND user_id=$2 FOR SHARE',[group,owner])).rows.length,
    'Группа недоступна',403);
}

async function summaries(tx, group, owner, trainingIds) {
  const map = new Map(trainingIds.map(id=>[id,{counts:{},mine:null}]));
  if (!trainingIds.length) return map;
  const {rows} = await tx.query(`SELECT training_id,reaction,count(*)::int AS count,bool_or(user_id=$3) AS mine
    FROM club_run_reactions WHERE group_id=$1 AND training_id=ANY($2::text[])
    GROUP BY training_id,reaction`,[group,trainingIds,owner]);
  for (const row of rows) {
    const target = map.get(row.training_id);
    target.counts[row.reaction] = row.count;
    if (row.mine) target.mine = row.reaction;
  }
  return map;
}

export async function clubFeed(db, owner, groupId, params) {
  const group = recordId(groupId), after = params.get('after');
  const cursor = after ? /^(\d{4}-\d\d-\d\d)\.([\w-]{10,85})$/.exec(after) : null;
  requireValue(!after || (cursor && validDate(cursor[1])), 'Некорректная страница ленты');
  return db.transaction(async tx=>{
    await clubMember(tx,owner,group);
    const result = await tx.query(`SELECT t.id,t.day::text AS date,t.owner_id AS "userId",a.name,
      CASE WHEN a.avatar IS NOT NULL THEN 'api/map-photos/'||a.id||'?v='||a.version END AS photo,
      t.distance_m AS "distanceM",t.duration_sec AS "durationSec",t.route,t.start_point AS point,(t.owner_id=$2) AS own,
      (SELECT p.content_hash FROM club_run_photos p WHERE p.training_id=t.id) AS photo_hash
      ${eligible} AND ($3::date IS NULL OR (t.day,t.id)<($3::date,$4::text))
      ORDER BY t.day DESC,t.id DESC LIMIT 21`, [group,owner,cursor?.[1]??null,cursor?.[2]??null]);
    const visible = result.rows.slice(0,20);
    const counts = await summaries(tx, group, owner, visible.map(row=>row.id));
    const rows = visible.map(({photo_hash,...row})=>({...row,runPhoto:photo_hash?photoPath(group,row.id,photo_hash):null,route:row.route?shortTrack(row.route):null,...counts.get(row.id)}));
    const last = rows.at(-1);
    return {rows,next:result.rows.length>20?last.date+'.'+last.id:null};
  });
}

export async function saveClubRunPhoto(db,owner,groupId,body) {
  const group=recordId(groupId),training=recordId(body?.trainingId),encoded=photoValue(body.photo,true);
  return db.transaction(async tx=>{
    await clubMember(tx,owner,group);
    const run=(await tx.query(`SELECT t.owner_id ${eligible} AND t.id=$2 FOR SHARE OF t,a,m`,[group,training])).rows[0];
    requireValue(run?.owner_id===owner,'Изменить фото может автор пробежки',403);
    if(!encoded){await tx.query('DELETE FROM club_run_photos WHERE training_id=$1',[training]);return {runPhoto:null};}
    const bytes=Buffer.from(encoded,'base64'),hash=createHash('sha256').update(bytes).digest('hex').slice(0,24);
    await tx.query(`INSERT INTO club_run_photos(training_id,jpeg,content_hash) VALUES($1,$2,$3)
      ON CONFLICT(training_id) DO UPDATE SET jpeg=excluded.jpeg,content_hash=excluded.content_hash,changed_at=clock_timestamp()`,[training,bytes,hash]);
    return {runPhoto:photoPath(group,training,hash)};
  });
}

export async function clubRunPhoto(db,owner,groupId,trainingId) {
  const group=recordId(groupId),training=recordId(trainingId);
  return db.transaction(async tx=>{
    await clubMember(tx,owner,group);
    const row=(await tx.query(`SELECT (SELECT p.jpeg FROM club_run_photos p WHERE p.training_id=t.id) jpeg ${eligible} AND t.id=$2`,[group,training])).rows[0];
    requireValue(row?.jpeg,'Фото недоступно',404);
    return Buffer.from(row.jpeg);
  });
}

export async function reactToRun(db, owner, groupId, body) {
  const group = recordId(groupId), training = recordId(body?.trainingId);
  const reaction = body.reaction === null ? null : choice(body.reaction,feedReactions.map(r=>r.id),'Выбери реакцию');
  return db.transaction(async tx=>{
    await clubMember(tx,owner,group);
    const run = (await tx.query(`SELECT t.id ${eligible} AND t.id=$2 FOR SHARE OF t,a,m`,[group,training])).rows[0];
    requireValue(run,'Пробежка недоступна',404);
    if (reaction === null) await tx.query('DELETE FROM club_run_reactions WHERE group_id=$1 AND training_id=$2 AND user_id=$3',[group,training,owner]);
    else await tx.query(`INSERT INTO club_run_reactions(group_id,training_id,user_id,reaction) VALUES($1,$2,$3,$4)
      ON CONFLICT(group_id,training_id,user_id) DO UPDATE SET reaction=excluded.reaction,changed_at=clock_timestamp()`,[group,training,owner,reaction]);
    return (await summaries(tx,group,owner,[training])).get(training);
  });
}
