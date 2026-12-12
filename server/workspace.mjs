import {recordAttempt} from './running-tools.mjs';
import {acceptEventTeam} from './shared-directories.mjs';
import {challengeChange} from './challenges.mjs';
import {joinLog,controlAccess,ownRequests} from './group-requests.mjs';
import {chooseOrganization,myOrganizations} from './group-organizations.mjs';
import {draftList,saveDraft,discardDraft,publishCompetition,archiveCompetition,teamInbox,inviteTeam} from './contest-lifecycle.mjs';
import {logContestAction,visibleContest,enrollGroup,openContestInvite,moderate,contestRotate} from './club-access.mjs';
import {consentEventTracks} from './event-tracks.mjs';
import {stickerId,giftArtLabel,saveAppearance,storeBadge} from './sport-art.mjs';
import {inviteToEvent} from './invitations.mjs';
import {directoryFor,directoryChange} from './directory.mjs';
import {topicList,notices,handleTeam} from './team-tools.mjs';
import {photoValue} from './profile.mjs';
import {associate} from './private-routes.mjs';
import {handleEvent,eventList,publicGroups,checkEventTraining,point} from './events.mjs';
import {
  chooseAttribute,
  competitionsFor,freezeParticipation,trainingImpact,
  joinCompetition,
  finalizeCompetitions,
  groupAttributes,
  requireAdmin,
  saveAttribute,
  setAdmin,
} from './competitions.mjs';
import { bounds, todayInMoscow, validDate } from '../src/domain/analytics.ts';
import { randomUUID } from 'node:crypto';
import { saveProfile } from './profile.mjs';
import {
  choice,
  digest,
  HttpError,
  integer,
  recordId,
  requireValue,
  string,
  token,
} from './validation.mjs';

const peers = `SELECT other.user_id AS id FROM memberships mine JOIN memberships other USING(group_id)
  WHERE mine.user_id=$1 UNION SELECT $1::text`;
const row = async (db, sql, args) => (await db.query(sql, args)).rows[0];
function versionConflict() {
  throw new HttpError(
    409,
    'Запись уже изменилась. Открой её снова, чтобы увидеть последнюю версию',
  );
}

export async function snapshot(db, owner, today = todayInMoscow()) {
  await finalizeCompetitions(db, owner, today);
  return db.transaction(async (tx) => {
    await tx.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ');
    const me = await row(
      tx,
      'SELECT id,login,email,theme,hide_map_runs,chat_pattern,chat_color,chat_opacity,app_accent,chat_motif,chat_tint,version,is_app_admin FROM accounts WHERE id=$1',
      [owner],
    );
    const rules=await row(tx,"SELECT id,points,step,gift_limit FROM reward_rules ORDER BY id DESC LIMIT 1");
    const levels=new Map((await tx.query("SELECT * FROM runner_levels WHERE owner_id IN ("+peers+")",[owner])).rows.map(l=>[l.owner_id,{xp:Number(l.xp),level:l.level,nextXp:Number(l.next_xp),progress:l.level===99?100:Math.min(100,Math.floor((Number(l.xp)-Number(l.base_xp))*100/(Number(l.next_xp)-Number(l.base_xp))))}]));
    const users = (
      await tx.query(
        'SELECT id,name,city,region,company,division,color,version,avatar IS NOT NULL AS has_photo, CASE WHEN id=$1 THEN gender END gender,CASE WHEN id=$1 THEN age END age FROM accounts WHERE id IN (' +
          peers +
          ') ORDER BY created_at,id',
        [owner],
      )
    ).rows.map(({ has_photo, version, ...u }) => ({
      ...u,
      team: '',level:levels.get(u.id)??{xp:0,level:1,nextXp:rules.step,progress:0},
      ...(has_photo ? { photo: 'api/photos/' + u.id + '?v=' + version } : {}),
    }));
    const ownRuns = (
      await tx.query(
        'SELECT id,day::text AS date,distance_m,duration_sec,note,version,deleted_at,event_id,start_point,share_route,public_route,import_vendor,route IS NOT NULL AS has_route,(SELECT p.source_id FROM private_service_runs p WHERE p.owner_id=t.owner_id AND p.provider=\x27strava\x27 AND p.route IS NOT NULL AND p.fetched_at>now()-interval \x277 days\x27 AND (p.training_id=t.id OR (p.training_id IS NULL AND p.started=t.import_start AND p.distance_m=t.import_distance_m)) ORDER BY (p.training_id IS NOT NULL) DESC,p.source_id LIMIT 1) strava_route FROM trainings t WHERE owner_id=$1 ORDER BY created_at,id',
        [owner],
      )
    ).rows;
    const goals = (
      await tx.query(
        `SELECT g.id,g.metric,g.period,g.target,g.version,g.group_id AS "groupId",g.company_name AS company,gr.name AS "groupName",CASE WHEN g.group_id IS NOT NULL THEN (SELECT CASE g.metric WHEN 'runs' THEN count(*) WHEN 'distance' THEN coalesce(sum(t.distance_m),0) ELSE coalesce(sum(t.duration_sec),0) END FROM memberships m JOIN accounts a ON a.id=m.user_id JOIN trainings t ON t.owner_id=m.user_id WHERE m.group_id=g.group_id AND (g.company_name='' OR lower(a.company)=lower(g.company_name)) AND t.deleted_at IS NULL AND t.day BETWEEN date_trunc(g.period,$2::date)::date AND $2::date) END AS actual FROM goals g LEFT JOIN running_groups gr ON gr.id=g.group_id WHERE (g.group_id IS NULL AND g.owner_id=$1) OR EXISTS(SELECT 1 FROM memberships m WHERE m.group_id=g.group_id AND m.user_id=$1) ORDER BY g.created_at,g.id`,[owner,today],
      )
    ).rows.map((g) => ({ ...g, target: Number(g.target), actual:g.actual==null?undefined:Number(g.actual) }));
    const attributes = await groupAttributes(tx, owner);
    const groups = (
      await tx.query(
        `SELECT g.id,g.name,g.description,g.owner_id,g.invite_code,g.private,g.approve_join,array_agg(m.user_id) FILTER (WHERE m.is_admin) admins,array_agg(m.user_id ORDER BY m.joined_at,m.user_id) members FROM running_groups g JOIN memberships m ON m.group_id=g.id WHERE g.id IN (SELECT group_id FROM memberships WHERE user_id=$1) GROUP BY g.id ORDER BY g.created_at,g.id`,
        [owner],
      )
    ).rows.map((g) => ({
      id: g.id,
      name: g.name,
      description: g.description,
      ownerId: g.owner_id,
      approval:g.approve_join, private:g.private,inviteCode: g.invite_code,
      memberIds: g.members,
      adminIds: g.admins ?? [],
      attributes: attributes.get(g.id) ?? [],
    }));
    const messages = (
      await tx.query(
        `SELECT m.id,m.group_id,m.author_id,m.created_at,m.body,m.topic,m.channel,m.geo,m.photo IS NOT NULL AS has_photo,m.recipient_id,m.sticker,m.chat_sticker_id FROM messages m JOIN memberships gm ON gm.group_id=m.group_id AND gm.user_id=$1 ORDER BY m.created_at,m.id`,
        [owner],
      )
    ).rows.map((m) => ({
      id: m.id,
      groupId: m.group_id,
      authorId: m.author_id,
      topic: m.channel??m.topic, location:m.geo??undefined,photo:m.has_photo?"api/chat-images/"+m.id:undefined,
      body: m.body,
      createdAt: new Date(m.created_at).toISOString(),
      ...(m.chat_sticker_id ? {stickerId:m.chat_sticker_id}:{}),
      ...(m.recipient_id ? { gift: { recipientId: m.recipient_id, sticker: m.sticker } } : {}),
    }));
    const stats = { week: {}, month: {} };
    const ranges = [bounds('week', today).start, bounds('month', today).start];
    const { rows } = await tx.query(
      `WITH peers AS (${peers}), periods(kind,start_day) AS (VALUES('week',$2::date),('month',$3::date))
      , daily AS (
        SELECT t.owner_id, t.day, sum(t.distance_m) distance, sum(t.duration_sec) duration,
          sum(t.distance_m) FILTER (WHERE t.duration_sec IS NOT NULL) timed_distance, count(*) runs,
          sum(t.distance_m) FILTER (WHERE t.owner_id=$1 OR
            (t.share_route AND NOT a.hide_map_runs AND t.import_vendor IS DISTINCT FROM 'strava')) visible_metres
        FROM trainings t JOIN peers p ON p.id=t.owner_id JOIN accounts a ON a.id=t.owner_id
        WHERE t.deleted_at IS NULL AND t.day BETWEEN least($2::date,$3::date) AND $4::date
        GROUP BY t.owner_id,t.day
      )
      SELECT p.id, periods.kind, coalesce(sum(d.distance),0) distance, coalesce(sum(d.duration),0) duration,
        coalesce(sum(d.timed_distance),0) timed_distance, coalesce(sum(d.runs),0) runs,
        jsonb_object_agg(d.day::text,d.visible_metres) FILTER (WHERE d.visible_metres>0) daily_metres
      FROM peers p CROSS JOIN periods LEFT JOIN daily d ON d.owner_id=p.id AND d.day>=periods.start_day
      GROUP BY p.id,periods.kind`,
      [owner, ...ranges, today],
    );
    for (const v of rows)
      stats[v.kind][v.id] = {
        distance: Number(v.distance),
        duration: Number(v.duration),
        timedDistance: Number(v.timed_distance),
        runs: Number(v.runs),
        dailyMetres: v.daily_metres ?? {},
      };
    return {
      viewer: { admin:me.is_app_admin, id: owner, login: me.login, email: me.email, version: me.version },
      stats,
      state: {
        version: 1,
        users,
        groups,
        goals,
        messages,
        eventTeamInvites:(await tx.query("SELECT e.id,e.title,g.id AS \"teamId\",g.name AS team,e.score_directory AS directory FROM event_scoring_groups sg JOIN running_groups g ON g.id=sg.group_id JOIN memberships m ON m.group_id=g.id AND m.user_id=$1 AND m.is_admin JOIN run_events e ON e.id=sg.event_id WHERE sg.accepted_at IS NULL AND e.finished_at IS NULL AND now()<((e.day::text||' '||e.start_clock)::timestamp AT TIME ZONE 'Europe/Moscow') ORDER BY e.day,e.id",[owner])).rows,events: await eventList(tx,owner),
        stickers:(await tx.query('SELECT symbol AS emoji,name,archived FROM sticker_library WHERE NOT archived OR $1 ORDER BY name',[me.is_app_admin])).rows,directory:await directoryFor(tx,owner),catalog: await publicGroups(tx),topics:await topicList(tx,owner),notices:await notices(tx,owner),rewardRules:{points:rules.points,step:rules.step,giftLimit:rules.gift_limit,version:rules.id},
        competitions: await competitionsFor(tx, owner, today),
        joinRequests: await ownRequests(tx,owner), myOrganizations: await myOrganizations(tx,owner),competitionDrafts: await draftList(tx,owner), contestInvitations: await teamInbox(tx,owner,today),
        trainings: ownRuns
          .filter((t) => !t.deleted_at)
          .map((t) => ({
            id: t.id,
            date: t.date,
            distanceM: t.distance_m,
            hasRoute: t.has_route, stravaRoute:t.strava_route??undefined,
            eventId:t.event_id??undefined, startPoint:t.start_point??undefined, shareRoute:t.share_route, mapAudience:t.import_vendor==='strava'||!t.share_route?'private':t.public_route?'all':'group',
            durationSec: t.duration_sec,
            note: t.note,
            source: t.import_vendor ? 'import' : 'manual',
            ...(t.import_vendor ? { importVendor: t.import_vendor } : {}),
            userId: owner,
            version: t.version,
          })),
        earnedRunIds: ownRuns.map((t) => t.id),
        theme: me.theme, hideMapRuns:me.hide_map_runs,
        chatPattern: me.chat_pattern,chatColor:me.chat_color,chatOpacity:me.chat_opacity,appAccent:me.app_accent,chatMotif:me.chat_motif,chatTint:me.chat_tint,
      },
    };
  });
}
export async function invitePreview(db, code) {
  const g = await row(
    db,
    'SELECT g.id,g.name,g.approve_join,count(m.user_id)::int AS members FROM running_groups g JOIN memberships m ON m.group_id=g.id WHERE g.invite_code=$1 GROUP BY g.id',
    [string(code, 96, 'Проверь ссылку')],
  );
  requireValue(g, 'Приглашение не найдено или уже заменено', 404);
  const {approve_join,...view}=g;return approve_join?{...view,approval:true}:view;
}
export async function avatarFor(db, owner, id) {
  const u = await row(db, 'SELECT avatar FROM accounts WHERE id=$2 AND id IN (' + peers + ')', [
    owner,
    recordId(id),
  ]);
  requireValue(u?.avatar, 'Фото недоступно', 404);
  return Buffer.from(u.avatar, 'base64');
}
export async function routeFor(db, owner, id) {
  const run = await row(
    db,
    'SELECT route FROM trainings WHERE id=$1 AND owner_id=$2 AND deleted_at IS NULL',
    [recordId(id), owner],
  );
  requireValue(run?.route, 'Маршрут недоступен', 404);
  return { route: run.route };
}
export function validatedTrack(value) {
  if (value == null) return null;
  requireValue(
    Array.isArray(value) && value.length > 0 && value.length <= 64,
    'Проверь участки маршрута',
  );
  let n = 0;
  for (const segment of value) {
    requireValue(
      Array.isArray(segment) && segment.length >= 2 && (n += segment.length) <= 512,
      'В маршруте должно быть не более 512 точек',
    );
    for (const p of segment)
      requireValue(
        Array.isArray(p) &&
          p.length === 2 &&
          p.every(Number.isFinite) &&
          Math.abs(p[0]) <= 90 &&
          Math.abs(p[1]) <= 180,
        'Некорректные координаты',
      );
  }
  return JSON.stringify(value);
}
async function membership(tx, owner, id) {
  requireValue(
    await row(tx, 'SELECT 1 FROM memberships WHERE user_id=$1 AND group_id=$2', [owner, id]),
    'Группа недоступна',
    403,
  );
}
async function saveTraining(tx, owner, c) {
  const id = recordId(c.id);
  requireValue(
    typeof c.date === 'string' &&
      validDate(c.date) &&
      c.date >= '1900-01-01' &&
      c.date <= todayInMoscow(),
    'Проверь дату пробежки',
  );
  const distance = integer(c.distanceM, 1, 1000000, 'Дистанция должна быть от 1 м до 1000 км');
  const duration =
    c.durationSec === null ? null : integer(c.durationSec, 1, 172800, 'Проверь длительность');
  const note = string(c.note, 250, 'Заметка слишком длинная', true);
  const eventId=await checkEventTraining(tx,owner,c.eventId,c.date);
  const startPoint=c.startPoint==null?null:JSON.stringify(point(c.startPoint));
  const audience=c.mapAudience==null?null:choice(c.mapAudience,['private','group','all'],'Выбери видимость пробежки');
  const shared=audience?audience!=='private':typeof c.shareRoute==='boolean'?c.shareRoute:null;
  if (c.version == null) {
    const r = await tx.query(
      'INSERT INTO trainings(id,owner_id,day,distance_m,duration_sec,note,event_id,start_point,share_route,public_route) VALUES($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9,$10) ON CONFLICT DO NOTHING RETURNING id',
      [id, owner, c.date, distance, duration, note,eventId,startPoint,shared??true,audience?audience==='all':shared===null],
    );
    if (!r.rows.length) versionConflict();
  } else {
    const r = await tx.query(
      'UPDATE trainings SET day=$3,distance_m=$4,duration_sec=$5,note=$6,event_id=CASE WHEN $8 THEN $9 ELSE event_id END,start_point=CASE WHEN $10 THEN $11::jsonb ELSE start_point END,share_route=COALESCE($12,share_route),public_route=COALESCE($13,public_route),version=version+1 WHERE id=$1 AND owner_id=$2 AND version=$7 AND deleted_at IS NULL RETURNING id',
      [
        id,
        owner,
        c.date,
        distance,
        duration,
        note,
        integer(c.version, 1, 2147483647, 'Проверь версию'),Object.hasOwn(c,'eventId'),eventId,Object.hasOwn(c,'startPoint'),startPoint,shared,audience?audience==='all':shared===false?false:null,
      ],
    );
    if (!r.rows.length) versionConflict();
  }
  if(Object.hasOwn(c,"stravaRoute"))await associate(tx,owner,id,c.stravaRoute);
}
const phoneSources = ['health-connect', 'apple-health'];

// The phone can wake up after the short-lived access token expires. Only an
// active session belonging to the account that enabled sync may import runs.
export async function importHealthRuns(db, sessionHash, input) {
  requireValue(sessionHash, 'Войди в свой аккаунт', 401);
  const provider = choice(input.provider, phoneSources, 'Проверь источник тренировок');
  requireValue(Array.isArray(input.runs) && input.runs.length > 0 && input.runs.length <= 8,
    'За раз можно передать от 1 до 8 пробежек');
  return db.transaction(async (tx) => {
    const session = await row(tx, `SELECT a.id FROM accounts a JOIN sessions s ON s.owner_id=a.id
      WHERE s.token_hash=$1 AND s.expires_at>now() FOR UPDATE OF a FOR SHARE OF s`, [sessionHash]);
    requireValue(session, 'Войди в свой аккаунт', 401);
    requireValue(session.id === input.accountId, 'Аккаунт изменился. Подключи синхронизацию снова', 409);
    const runs = input.runs.map(run => {
      requireValue(run && typeof run === 'object' && run.durationSec != null, 'Проверь данные пробежки');
      return { vendor: provider, healthId: recordId(run.healthId), start: run.start,
        distanceM: run.distanceM, durationSec: run.durationSec, route: run.route };
    });
    await freezeParticipation(tx);
    return importTrainings(tx, session.id, {accountId: session.id, runs}, provider);
  });
}

export async function importTrainings(tx, owner, command, provider) {
  requireValue(command.accountId === owner, 'Аккаунт изменился. Выбери тренировку снова', 409);
  requireValue(
    Array.isArray(command.runs) && command.runs.length > 0 && command.runs.length <= 50,
    'За один раз можно добавить от 1 до 50 пробежек',
  );
  let inserted = 0;let attemptSeconds=null;const newIds=[];
  for (const run of command.runs) {
    requireValue(run && typeof run === 'object', 'Проверь данные пробежки');
    const vendor = string(run.vendor, 48, 'Некорректный источник');
    const fromPhone = phoneSources.includes(vendor);
    const audience=vendor==='strava'||fromPhone?'private':choice(run.mapAudience??'all',['all','group','private'],'Проверь видимость пробежки');
    // Keep platform record IDs out of the public journal. Re-reading a corrected
    // sample must also respect edits and deletions already made in Virgin42.
    const healthId = fromPhone && run.healthId
      ? 'health-' + digest([owner, vendor, recordId(run.healthId)].join('|')).slice(0,40)
      : null;
    requireValue(/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(vendor), 'Некорректный источник');
    const start = integer(
      run.start,
      631065600,
      Math.floor(Date.now() / 1000) + 300,
      'Проверь время старта',
    );
    const distance = integer(run.distanceM, 1, 1000000, 'Дистанция должна быть от 1 м до 1000 км');
    const duration =
      run.durationSec === null ? null : integer(run.durationSec, 1, 172800, 'Проверь длительность');
    const day = todayInMoscow(new Date(start * 1000));
    // Re-exports of the same run retain the original start and distance after edits/deletion.
    const route = validatedTrack(run.route);
    const label=provider==='coros'&&/^\d{1,24}$/.test(run.corosLabel??'')?run.corosLabel:null;
    const suuntoKey=provider==='suunto' ? run.suuntoKey ?? null : null;
    const fitAfter=suuntoKey ? run.suuntoFitAfter ?? null : null;
    const seen = await row(
      tx,
      `SELECT id FROM trainings WHERE owner_id=$1 AND (
        id=$7 OR suunto_key=$6 OR coros_label=$5 OR
        ((coros_label IS NULL OR $5::text IS NULL OR coros_label=$5)
         AND (suunto_key IS NULL OR $6::text IS NULL OR suunto_key=$6)
         AND ((import_start=$2 AND import_distance_m=$3)
           OR (($8::boolean OR import_vendor IN ('health-connect','apple-health'))
              AND import_vendor<>'strava' AND $4<>'strava'
              AND import_start BETWEEN $2-3 AND $2+3
              AND abs(import_distance_m-$3)<=greatest(10,least(100,$3/100)))
           OR (import_vendor=$4 AND (($4='coros' AND ($5 IS NOT NULL OR coros_label IS NOT NULL))
              OR ($4='suunto' AND ($6 IS NOT NULL OR suunto_key IS NOT NULL)))
              AND abs(import_start-$2)<=2 AND abs(import_distance_m-$3)<=10))))
        ORDER BY COALESCE(id=$7,false) DESC,COALESCE(suunto_key=$6,false) DESC,COALESCE(coros_label=$5,false) DESC,
          abs(import_start-$2),abs(import_distance_m-$3),id LIMIT 1`,
      [owner,start,distance,vendor,label,suuntoKey,healthId,fromPhone],
    );
    if (seen) {
      if (suuntoKey) await tx.query(`UPDATE trainings SET suunto_key=COALESCE(suunto_key,$2),
        suunto_fit_after=COALESCE($3::timestamptz,suunto_fit_after) WHERE id=$1`,[seen.id,suuntoKey,fitAfter]);
      if(label)await tx.query('UPDATE trainings SET coros_label=COALESCE(coros_label,$2),coros_fit=coros_fit OR $3 WHERE id=$1 AND deleted_at IS NULL',[seen.id,label,!!run.corosFit]);
      if (route)
        await tx.query(
          `UPDATE trainings SET route=$2::jsonb,
             share_route=CASE WHEN $3 THEN false ELSE share_route END,
             public_route=CASE WHEN $3 THEN false ELSE public_route END
           WHERE id=$1 AND route IS NULL AND deleted_at IS NULL`,
          [seen.id,route,fromPhone || (provider==='suunto' && audience==='private')],
        );
      continue;
    }
    const eventId=run.eventId?await checkEventTraining(tx,owner,recordId(run.eventId),day):null;
    const result = await tx.query(
      `INSERT INTO trainings(id,owner_id,day,distance_m,duration_sec,import_vendor,import_start,import_distance_m,route,event_id,coros_label,coros_fit,share_route,public_route,suunto_key,suunto_fit_after)
       VALUES($1,$2,$3,$4,$5,$6,$7,$4,$8::jsonb,$9,$10,$11,$12,$13,$14,$15::timestamptz)
       ON CONFLICT ON CONSTRAINT training_import_once DO NOTHING RETURNING id`,
      [healthId??randomUUID(),owner,day,distance,duration,vendor,start,route,eventId,label,!!label&&!!run.corosFit,audience!=='private',audience==='all',suuntoKey,fitAfter],
    );
    if(result.rows.length&&run.segmentAttempt)attemptSeconds=await recordAttempt(tx,owner,result.rows[0].id,run);
    if(command.scoreImpact&&result.rows[0])newIds.push(result.rows[0].id);
    inserted += result.rows.length;
  }
  return { inserted, duplicates: command.runs.length - inserted,...(command.scoreImpact?{scoreImpact:await trainingImpact(tx,owner,newIds)}:{}),...(command.runs.some(r=>r.segmentAttempt)?{attemptSeconds}:{}) };
}
async function saveGoal(tx, owner, c) {
  const id = recordId(c.id),
    metric = choice(c.metric, ['distance', 'duration', 'runs'], 'Проверь метрику цели'),
    period = choice(c.period, ['week', 'month', 'year'], 'Проверь период цели');
  const target = integer(
    c.target,
    1,
    metric === 'runs' ? 1e6 : metric === 'duration' ? 3.6e9 : 1e9,
    'Проверь значение цели',
  );
  const group=c.groupId?recordId(c.groupId):null,company=group?string(c.company??'',100,'Сократи название компании',true):'';
  if(group)await requireAdmin(tx,owner,group);
  const args = [id, owner, metric, period, target,group,company];
  const r =
    c.version == null
      ? await tx.query(
          'INSERT INTO goals(id,owner_id,metric,period,target,group_id,company_name) VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT DO NOTHING RETURNING id',
          args,
        )
      : await tx.query(
          'UPDATE goals SET metric=$3,period=$4,target=$5,company_name=$7,version=version+1 WHERE id=$1 AND group_id IS NOT DISTINCT FROM $6::text AND (group_id IS NOT NULL OR owner_id=$2) AND version=$8 RETURNING id',
          [...args, integer(c.version, 1, 2147483647, 'Проверь версию')],
        );
  if (!r.rows.length) versionConflict();
}
async function change(tx, owner, c, platform) {
  switch (c.type) {
    case 'event.tracks':return consentEventTracks(tx,owner,c);
    case 'event.invite':return inviteToEvent(tx,owner,c);
    case 'directory.save':case 'directory.archive':case 'directory.review':return directoryChange(tx,owner,c);
    case 'sticker.save': case 'topic.save': case 'topic.read': case 'rules.save': case 'notices.read':return handleTeam(tx,owner,c);
    case 'event.brief':case 'event.pace':case 'event.reply':case 'event.alert': case 'event.create': case 'event.finish': case 'event.join': case 'event.publish': return handleEvent(tx,owner,c);
    case 'event.team.accept':return acceptEventTeam(tx,owner,c);
    case 'challenge.create': case 'challenge.join':return challengeChange(tx,owner,c);
    case 'group.approval': case 'group.request.review': case 'group.request.cancel': return controlAccess(tx,owner,c,platform);
    case 'group.join.open':return enrollGroup(tx,owner,{id:c.id},platform);
    case 'group.moderate':case 'competition.moderate':return moderate(tx,owner,c);
    case 'competition.rotate':return contestRotate(tx,owner,c.id);
    case 'competition.invite':{const id=await openContestInvite(tx,owner,c.code);return joinCompetition(tx,owner,{...c,id,type:'competition.join',viaLink:true})}
    case 'group.admin':
      return setAdmin(tx, owner, c);
    case 'attribute.save':
      return saveAttribute(tx, owner, c);
    case 'attribute.choose':
      return chooseAttribute(tx, owner, c);
    case 'competition.cancel': case 'competition.join': case 'competition.team': return joinCompetition(tx,owner,c);
    case 'competition.draft.save': return saveDraft(tx,owner,c);
    case 'competition.draft.delete': return discardDraft(tx,owner,c);
    case 'group.organization': return chooseOrganization(tx,owner,c);
    case 'competition.team.invite': return inviteTeam(tx,owner,c);
    case 'competition.archive': return archiveCompetition(tx,owner,c);
    case 'competition.create': return publishCompetition(tx,owner,c);
    case 'training.save':
      return saveTraining(tx, owner, c);
    case 'training.import':
      return importTrainings(tx, owner, c);
    case 'goal.save':
      return saveGoal(tx, owner, c);
    case 'training.delete':
    case 'goal.delete': {
      if(c.type==='goal.delete'){const g=await row(tx,'SELECT group_id FROM goals WHERE id=$1',[recordId(c.id)]);if(g?.group_id){await requireAdmin(tx,owner,g.group_id);const r=await tx.query('DELETE FROM goals WHERE id=$1 AND group_id=$2 AND version=$3 RETURNING id',[c.id,g.group_id,integer(c.version,1,2147483647,'Проверь версию')]);if(!r.rows.length)versionConflict();return}}
      const sql =
        c.type === 'training.delete'
          ? 'UPDATE trainings SET deleted_at=now(),version=version+1 WHERE id=$1 AND owner_id=$2 AND version=$3 AND deleted_at IS NULL RETURNING id'
          : 'DELETE FROM goals WHERE id=$1 AND owner_id=$2 AND version=$3 RETURNING id';
      const r = await tx.query(sql, [
        recordId(c.id),
        owner,
        integer(c.version, 1, 2147483647, 'Проверь версию'),
      ]);
      if (!r.rows.length) versionConflict();
      return;
    }
    case 'profile.save':
      return saveProfile(tx, owner, c);
    case 'map.privacy':
      requireValue(typeof c.hidden==='boolean','Проверь видимость пробежек');
      await tx.query('UPDATE accounts SET hide_map_runs=$2 WHERE id=$1',[owner,c.hidden]);return;
    case 'theme.set':
      return tx.query('UPDATE accounts SET theme=$2 WHERE id=$1', [
        owner,
        choice(c.theme, ['light', 'dark', 'system'], 'Проверь тему'),
      ]);
    case 'appearance.save':return saveAppearance(tx,owner,c);
    case 'competition.badge':{const id=recordId(c.id),match=await row(tx,'SELECT group_id FROM group_competitions c WHERE c.id=$1 AND '+visibleContest('c','$2'),[id,owner]);requireValue(match,'Соревнование не найдено',404);await requireAdmin(tx,owner,match.group_id);await storeBadge(tx,id,c.badge);await logContestAction(tx,id,owner,'badge_changed');return}
    case 'pattern.style':return tx.query('UPDATE accounts SET chat_color=$2,chat_opacity=$3 WHERE id=$1',[owner,choice(c.color,['green','blue','amber'],'Проверь цвет'),integer(c.opacity,0,40,'Проверь насыщенность')]);
    case 'pattern.set':
      requireValue(typeof c.enabled === 'boolean', 'Проверь фон чата');
      return tx.query('UPDATE accounts SET chat_pattern=$2 WHERE id=$1', [owner, c.enabled]);
    case 'group.create': {
      const id = recordId(c.id);
      await tx.query(
        'INSERT INTO running_groups(id,name,description,owner_id,invite_code,private) VALUES($1,$2,$3,$4,$5,$6)',
        [
          id,
          string(c.name, 60, 'Укажи название группы'),
          string(c.description, 500, 'Сократи описание группы', true),
          owner,
          token(),c.private===true,
        ],
      );
      await joinLog(tx,id,owner,'created','link',platform);
      return tx.query('INSERT INTO memberships(group_id,user_id,is_admin) VALUES($1,$2,true)', [
        id,
        owner,
      ]);
    }
    case 'group.join':return enrollGroup(tx,owner,{code:c.code},platform);
    case 'group.rotate': {
      const groupId = recordId(c.id);
      await requireAdmin(tx, owner, groupId);
      await tx.query('UPDATE running_groups SET invite_code=$2 WHERE id=$1', [groupId, token()]);
      await joinLog(tx,groupId,owner,'rotated','link',platform);
      return;
    }
    case 'message.send': {
      const gid = recordId(c.groupId);
      await membership(tx, owner, gid);
      const channel=string(c.topic,86,'Проверь тему');const chan=await row(tx,'SELECT name,archived FROM group_topics WHERE group_id=$1 AND topic_key=$2',[gid,channel]);requireValue(chan&&!chan.archived,'Эта тема недоступна для отправки');const topic=['general','events','competition'].includes(channel)?channel:'general';const attachment=c.photo?photoValue(c.photo,true):null,geo=c.location?JSON.stringify(point(c.location)):null;
      const art=c.stickerId==null?null:stickerId(c.stickerId);requireValue(!(art&&c.gift),'Выбери сообщение или подарок');
      const body = string(c.body, c.gift ? 300 : 2000, 'Введи текст сообщения',Boolean(attachment||geo||art));
      let recipient = null,
        sticker = null;
      if (c.gift) {
        recipient = recordId(c.gift.recipientId);
        requireValue(recipient !== owner, 'Выбери другого участника');
        await membership(tx, recipient, gid);
        sticker=string(c.gift.sticker,16,'Выбери стикер');const giftName=giftArtLabel(sticker);if(!sticker.startsWith('art:'))requireValue(await row(tx,'SELECT 1 FROM sticker_library WHERE symbol=$1 AND NOT archived',[sticker]),'Стикер недоступен');
        const count = await row(
          tx,
          "SELECT count(*)::int AS n FROM messages WHERE author_id=$1 AND recipient_id IS NOT NULL AND (created_at AT TIME ZONE 'Europe/Moscow')::date=$2::date",
          [owner, todayInMoscow()],
        );
        const {gift_limit}=await row(tx,'SELECT gift_limit FROM reward_rules ORDER BY id DESC LIMIT 1');requireValue(count.n<gift_limit,'Дневной лимит подарков исчерпан',429);
        await tx.query("INSERT INTO notices(owner_id,kind,title,body,group_id) VALUES($1,'gift','Тебе подарок',$2,$3)",[recipient,giftName+' · '+chan.name,gid]);
      }
      return tx.query(
        'INSERT INTO messages(id,group_id,topic,author_id,body,recipient_id,sticker,channel,photo,geo,chat_sticker_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11)',
        [recordId(c.id), gid, topic, owner, body, recipient, sticker,channel,attachment,geo,art],
      );
    }
    default:
      throw new HttpError(400, 'Неизвестное изменение');
  }
}
export async function applyChange(db, owner, requestId, command, platform='unknown') {
  requireValue(command && typeof command === 'object' && !Array.isArray(command), 'Проверь данные');
  const id = recordId(requestId),
    fingerprint = digest(JSON.stringify(command));
  return db.transaction(async (tx) => {
    await tx.query('SELECT id FROM accounts WHERE id=$1 FOR UPDATE', [owner]);
    const prior = await row(
      tx,
      'SELECT payload_hash,result FROM operations WHERE owner_id=$1 AND request_id=$2',
      [owner, id],
    );
    if (prior) {
      requireValue(
        prior.payload_hash === fingerprint,
        'Этот запрос уже обработан с другими данными',
        409,
      );
      return prior.result;
    }
    await freezeParticipation(tx);
    const result = await change(tx, owner, command,platform);
    if(command.type==='competition.create'||command.type==='competition.team')await freezeParticipation(tx);
    const receipt = command.type === 'training.import' ? result : command.type==='training.save'&&command.scoreImpact&&command.version==null?{scoreImpact:await trainingImpact(tx,owner,[command.id])}:null;
    await tx.query(
      'INSERT INTO operations(owner_id,request_id,payload_hash,result) VALUES($1,$2,$3,$4::jsonb)',
      [owner, id, fingerprint, receipt ? JSON.stringify(receipt) : null],
    );
    return receipt;
  });
}
export async function groupRoutes(db,owner,id){await membership(db,owner,recordId(id));return (await db.query("SELECT t.id,t.day::text AS date,t.route,t.start_point AS point,a.name FROM memberships m JOIN trainings t ON t.owner_id=m.user_id JOIN accounts a ON a.id=t.owner_id WHERE m.group_id=$1 AND m.user_id<>$2 AND NOT a.hide_map_runs AND t.share_route AND t.import_vendor IS DISTINCT FROM 'strava' AND t.deleted_at IS NULL AND (t.route IS NOT NULL OR t.start_point IS NOT NULL) ORDER BY t.day DESC,t.id LIMIT 100",[id,owner])).rows}
