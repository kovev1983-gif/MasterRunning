import {directoryTemplate,bindDirectory} from './shared-directories.mjs';
import {companyForContest} from './group-organizations.mjs';
import {visibleContest} from './club-access.mjs';
import {storeBadge} from './sport-art.mjs';
import { rankRows, todayInMoscow, validDate } from '../src/domain/analytics.ts';
import { choice, integer, recordId, requireValue, string } from './validation.mjs';

const first = async (tx, sql, args) => (await tx.query(sql, args)).rows[0];
const normalized = (name) =>
  name.normalize('NFKC').toLocaleLowerCase('ru').replace(/\s+/g, ' ').trim();

export async function requireAdmin(tx, owner, groupId) {
  const admin = await first(
    tx,
    'SELECT is_admin FROM memberships WHERE group_id=$1 AND user_id=$2 FOR SHARE',
    [recordId(groupId), owner],
  );
  requireValue(admin?.is_admin, 'Действие доступно администратору группы', 403);
}
export async function setAdmin(tx, owner, c) {
  const gid = recordId(c.groupId),
    userId = recordId(c.userId);
  const group = await first(tx, 'SELECT owner_id FROM running_groups WHERE id=$1 FOR UPDATE', [
    gid,
  ]);
  await requireAdmin(tx, owner, gid);
  requireValue(
    group && userId !== group.owner_id && (c.enabled || group.owner_id === owner),
    'Снимать администраторов может владелец. Роль владельца постоянна',
    403,
  );
  requireValue(owner !== userId && typeof c.enabled === 'boolean', 'Проверь участника и роль');
  const { rows } = await tx.query(
    'UPDATE memberships SET is_admin=$3 WHERE group_id=$1 AND user_id=$2 RETURNING user_id',
    [gid, userId, c.enabled],
  );
  requireValue(rows.length, 'Участник не найден', 404);
}
export async function saveAttribute(tx, owner, c) {
  const groupId = recordId(c.groupId),
    id = recordId(c.id);
  await requireAdmin(tx, owner, groupId);
  const previous = await first(
    tx,
    'SELECT options,version,moderation_blocked FROM group_attributes WHERE id=$1 AND group_id=$2 FOR UPDATE',
    [id, groupId],
  );
  requireValue(!previous?.moderation_blocked,'Этот справочник заблокирован модератором',403);
  requireValue(
    (previous?.version ?? 0) === (c.version ?? 0),
    'Атрибут изменился. Открой его снова',
    409,
  );
  const name = string(c.name, 64, 'Укажи название атрибута');
  requireValue(
    Array.isArray(c.options) && c.options.length >= 2 && c.options.length <= 100,
    'Добавь от 2 до 100 значений',
  );
  const options = c.options.map((o) => {
    requireValue(o && typeof o === 'object', 'Проверь значение атрибута');
    return {
      id: recordId(o.id),
      label: string(o.label, 64, 'Укажи название значения'),
      archived: o.archived === true,
    };
  });
  requireValue(
    new Set(options.map((o) => normalized(o.label))).size === options.length &&
      new Set(options.map((o) => o.id)).size === options.length,
    'Значения должны различаться',
  );
  requireValue(
    !previous || previous.options.every((old) => options.some((o) => o.id === old.id)),
    'Значение можно перенести в архив',
  );
  const archived = c.archived === true;
  requireValue(
    archived || options.filter((o) => !o.archived).length >= 2,
    'Оставь хотя бы два действующих значения',
  );
  const version = (previous?.version ?? 0) + 1,
    payload = JSON.stringify(options);
  if (previous) {
    await tx.query(
      'UPDATE group_attributes SET name=$2,name_key=$3,options=$4::jsonb,archived=$5,version=$6 WHERE id=$1 AND group_id=$7',
      [id, name, normalized(name), payload, archived, version, groupId],
    );
  } else {
    await tx.query(
      'INSERT INTO group_attributes(id,group_id,name,name_key,options,archived) VALUES($1,$2,$3,$4,$5::jsonb,$6)',
      [id, groupId, name, normalized(name), payload, archived],
    );
  }
  await tx.query(
    'INSERT INTO group_attribute_versions(attribute_id,version,actor_id,name,options,archived) VALUES($1,$2,$3,$4,$5::jsonb,$6)',
    [id, version, owner, name, payload, archived],
  );
}
export async function chooseAttribute(tx, owner, c) {
  const attr = await first(
    tx,
    'SELECT a.id,a.options,a.archived,m.joined_at FROM group_attributes a JOIN memberships m ON m.group_id=a.group_id AND m.user_id=$2 WHERE a.id=$1 AND NOT a.moderation_blocked FOR SHARE OF a',
    [recordId(c.id), owner],
  );
  requireValue(attr && !attr.archived, 'Атрибут недоступен', 403);
  const selected = c.valueId === null ? null : recordId(c.valueId);
  requireValue(
    !selected || attr.options.some((o) => o.id === selected && !o.archived),
    'Выбери действующее значение',
  );
  const last = await first(
    tx,
    'SELECT value_id FROM group_attribute_choices WHERE attribute_id=$1 AND user_id=$2 AND changed_at>=$3 ORDER BY change_id DESC LIMIT 1',
    [attr.id, owner,attr.joined_at],
  );
  if ((last?.value_id ?? null) !== selected)
    await tx.query(
      'INSERT INTO group_attribute_choices(attribute_id,user_id,value_id) VALUES($1,$2,$3)',
      [attr.id, owner, selected],
    );
}
export async function groupAttributes(tx, owner) {
  const { rows } = await tx.query(
    `SELECT a.id,a.group_id,a.name,a.options,a.archived,a.version,
    coalesce((SELECT jsonb_object_agg(ch.user_id,ch.value_id) FROM (
      SELECT DISTINCT ON (user_id) user_id,value_id FROM group_attribute_choices WHERE attribute_id=a.id ORDER BY user_id,change_id DESC
    ) ch WHERE ch.value_id IS NOT NULL),'{}'::jsonb) choices
    FROM group_attributes a JOIN memberships m ON m.group_id=a.group_id AND m.user_id=$1 WHERE NOT a.moderation_blocked ORDER BY a.name,a.id`,
    [owner],
  );
  const byGroup = new Map();
  for (const { group_id, ...attr } of rows) {
    if (!byGroup.has(group_id)) byGroup.set(group_id, []);
    byGroup.get(group_id).push(attr);
  }
  return byGroup;
}
async function teamFilter(tx,gid,c){if(!c.teamAttributeId&&!c.teamValueId)return [null,null];const attr=recordId(c.teamAttributeId),v=recordId(c.teamValueId),a=await first(tx,'SELECT options FROM group_attributes WHERE id=$1 AND group_id=$2 AND NOT archived',[attr,gid]);requireValue(a?.options.some(o=>o.id===v&&!o.archived),'Проверь атрибут приглашённой группы');return [attr,v]}
export async function audit(tx,id,gid,who,action){await tx.query('INSERT INTO contest_audit(contest_id,group_id,actor_id,action) VALUES($1,$2,$3,$4)',[id,gid,who,action]);}
export async function createCompetition(tx, owner, c, today = todayInMoscow()) {
  const groupId = recordId(c.groupId);
  await requireAdmin(tx, owner, groupId);
  const id = recordId(c.id),
    title = string(c.title, 80, 'Укажи название соревнования');
  requireValue(
    typeof c.start === 'string' &&
      typeof c.end === 'string' &&
      validDate(c.start) &&
      validDate(c.end) &&
      c.start >= '1900-01-01' &&
      c.end >= c.start &&
      c.end >= today,
    'Проверь даты соревнования',
  );
  const metric = choice(c.metric, ['distance', 'duration', 'pace', 'runs','participation'], 'Проверь метрику');
  const field=c.profileField==null?null:choice(c.profileField,['region','division','gender','company'],'Выбери поле профиля');
  const sharedId=c.sharedDirectoryId?recordId(c.sharedDirectoryId):null;requireValue(!sharedId||(!c.attributeId&&!c.profileField&&!c.campCount&&!c.directoryCompanyId&&!c.teamAttributeId),'Выбери один справочник зачёта');
  const shared=sharedId?await directoryTemplate(tx,groupId,sharedId):null;
  const attribute = (sharedId&&c.scope!=='inter')?sharedId:c.attributeId == null ? null : recordId(c.attributeId);
  const target =
    c.target == null ? null : integer(c.target, 1, 1_000_000_000, 'Проверь цель соревнования');
  const camps = c.campCount == null ? null : integer(c.campCount, 2, 8, 'Выбери от 2 до 8 лагерей');
  requireValue(
    !(attribute && camps) && !(field&&(camps||attribute)) && Boolean(camps) === Boolean(c.balanceBy),
    'Выбери один способ деления на лагеря',
  );
  const indicator = camps
    ? choice(c.balanceBy, ['distance', 'duration', 'runs'], 'Проверь показатель баланса')
    : null;
  const aggregation = choice(
    c.aggregation,
    ['sum', 'avg_participant', 'avg_active'],
    'Проверь режим зачёта',
  );
  requireValue(
    aggregation === 'sum' || ((attribute || field || camps || c.directoryCompanyId || c.scope==='inter') && metric !== 'pace'),
    'Выбери подходящий режим зачёта',
  );
  const inter=c.scope==="inter";
  const org=c.directoryCompanyId==null?null:recordId(c.directoryCompanyId);
  requireValue(!org||(!inter&&!attribute&&!field&&!camps),'Выбери один способ командного зачёта');
  requireValue(metric!=='participation'||((inter||attribute||field||camps||org)&&aggregation==='sum'&&!target&&(c.challengeMode??'classic')==='classic'&&!c.midExit),'Для доли вышедших выбери командный рейтинг с постоянным составом');
  const companyName=org?await companyForContest(tx,groupId,org):null;
  requireValue(!inter||(!attribute&&!field&&!camps&&!c.selectedIds),"В межгрупповом зачёте состав определяют команды");
  if (attribute) {
    requireValue(
      await first(
        tx,
        'SELECT 1 FROM group_attributes WHERE id=$1 AND group_id=$2 AND archived=false FOR SHARE',
        [attribute, groupId],
      ),
      'Атрибут недоступен',
    );
  }
  const selected = c.selectedIds ?? null;
  if (selected !== null) {
    requireValue(Array.isArray(selected) && selected.length > 0, 'Выбери хотя бы одного участника');
    const ids = selected.map(recordId);
    requireValue(new Set(ids).size === ids.length, 'Проверь список участников');
    const { n } = await first(
      tx,
      'SELECT count(*)::int n FROM memberships WHERE group_id=$1 AND user_id IN (SELECT jsonb_array_elements_text($2::jsonb))',
      [groupId, JSON.stringify(ids)],
    );
    requireValue(n === ids.length, 'Пригласить можно участников этой группы');
  }
  if (camps) {
    const size =
      selected?.length ??
      (await first(tx, 'SELECT count(*)::int n FROM memberships WHERE group_id=$1', [groupId])).n;
    requireValue(size >= camps, 'Для каждого лагеря нужен хотя бы один участник');
  }
  await tx.query(
    `INSERT INTO group_competitions(id,group_id,author_id,title,metric,aggregation,attribute_id,start_day,end_day,roster_at,selected_ids,target,camp_count,balance_by)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8::date,$9::date,GREATEST(clock_timestamp(),$8::date::timestamp AT TIME ZONE 'Europe/Moscow'),
    CASE WHEN $10::jsonb IS NULL THEN NULL ELSE ARRAY(SELECT jsonb_array_elements_text($10::jsonb)) END,$11,$12,$13)`,
    [
      id,
      groupId,
      owner,
      title,
      metric,
      aggregation,
      attribute,
      c.start,
      c.end,
      selected === null ? null : JSON.stringify(selected),
      target,
      camps,
      indicator,
    ],
  );
  if(shared)await tx.query('UPDATE group_competitions SET shared_directory=$2::jsonb WHERE id=$1',[id,JSON.stringify(shared)]);
  if(org)await tx.query('UPDATE group_competitions SET directory_company_id=$2,directory_company_name=$3 WHERE id=$1',[id,org,companyName]);
  const restricted=c.private===true||(!org&&!!(await first(tx,'SELECT private FROM running_groups WHERE id=$1',[groupId])).private);
  if(restricted){await tx.query('UPDATE group_competitions SET private=true WHERE id=$1',[id]);await tx.query('INSERT INTO contest_access(contest_id,user_id) VALUES($1,$2)',[id,owner])}
  if(field)await tx.query('UPDATE group_competitions SET profile_field=$2 WHERE id=$1',[id,field]);
  if(c.badge!=null)await storeBadge(tx,id,c.badge);
  const mode=choice(c.challengeMode??'classic',['classic','shared','first'],'Проверь формат соревнования');requireValue(mode==='classic'||(target&&metric!=='pace'&&aggregation==='sum'),'Для челленджа укажи цель и суммарный зачёт');await tx.query('UPDATE group_competitions SET challenge_mode=$2,join_only=$3,mid_exit=$4 WHERE id=$1',[id,mode,inter&&c.joinOnly===true,inter&&c.midExit===true]);await audit(tx,id,groupId,owner,'create');
  if(inter){
    await tx.query('UPDATE group_competitions SET inter_group=true WHERE id=$1',[id]);
    const [attr,v]=await teamFilter(tx,groupId,c);await tx.query('INSERT INTO competing_groups(competition_id,group_id,accepted_at,attribute_id,value_id) VALUES($1,$2,now(),$3,$4)',[id,groupId,attr,v]);
    if(shared){const binding=await bindDirectory(tx,owner,groupId,shared,sharedId);await tx.query('UPDATE competing_groups SET shared_attr=$3,shared_map=$4::jsonb WHERE competition_id=$1 AND group_id=$2',[id,groupId,...binding]);}
    const invites=c.invitedGroups??[];requireValue(Array.isArray(invites)&&invites.length<=100,'Проверь список групп');
    for(const gid of new Set(invites)){if(gid===groupId)continue;requireValue(await first(tx,'SELECT 1 FROM running_groups rg WHERE rg.id=$1 AND (NOT rg.private OR EXISTS(SELECT 1 FROM memberships m WHERE m.group_id=rg.id AND m.user_id=$2))',[recordId(gid),owner]),'Группа не найдена');await tx.query('INSERT INTO competing_groups(competition_id,group_id) VALUES($1,$2) ON CONFLICT DO NOTHING',[id,gid]);await audit(tx,id,gid,owner,'invited');await tx.query("INSERT INTO notices(owner_id,kind,title,body,group_id) SELECT user_id,'contest.invite','Группу приглашают в соревнование',$2,$1 FROM memberships WHERE group_id=$1 AND is_admin",[gid,title]);}
  }
  if(!restricted)await tx.query(
    "INSERT INTO messages(id,group_id,topic,author_id,body) VALUES($1,$2,'competition',$3,$4)",
    [
      'competition-' + id,
      groupId,
      owner,
      'Открыто соревнование «' + title + '». ' + c.start + ' — ' + c.end + '.',
    ],
  );
}

export const entrants = `WITH contests AS (
  SELECT c.* FROM group_competitions c WHERE c.id IN (SELECT jsonb_array_elements_text($1::jsonb))
), base AS (
  SELECT c.id AS cid,GREATEST(c.start_day,CASE WHEN c.private THEN (ca.joined_at AT TIME ZONE 'Europe/Moscow')::date END) AS start_day,c.end_day,c.metric,c.aggregation,m.user_id,c.camp_count,coalesce(history.score,0) as prior_score,
    CASE WHEN c.directory_company_id IS NOT NULL THEN org.division_id WHEN c.profile_field IS NOT NULL THEN 'profile-'||md5(lower(c.profile_field||':'||ph.label)) WHEN c.attribute_id IS NULL THEN u.id ELSE opt.item->>'id' END AS bucket_id,
    CASE WHEN c.directory_company_id IS NOT NULL THEN org.division_name WHEN c.profile_field IS NOT NULL THEN ph.label WHEN c.attribute_id IS NULL THEN u.name ELSE opt.item->>'label' END AS bucket_name
  FROM contests c JOIN memberships m ON m.group_id=c.group_id AND m.joined_at<=c.roster_at
    AND (c.selected_ids IS NULL OR m.user_id=ANY(c.selected_ids))
  LEFT JOIN LATERAL (SELECT h.company_id,h.division_id,h.division_name FROM group_organization_choices h WHERE c.directory_company_id IS NOT NULL AND h.group_id=m.group_id AND h.user_id=m.user_id AND h.changed_at BETWEEN m.joined_at AND c.roster_at ORDER BY h.changed_at DESC,h.revision DESC LIMIT 1) org ON c.directory_company_id IS NOT NULL
  LEFT JOIN contest_access ca ON ca.contest_id=c.id AND ca.user_id=m.user_id
  JOIN accounts u ON u.id=m.user_id
  LEFT JOIN LATERAL (SELECT virgin42_camp_label(c.profile_field,h.region,h.company,h.division,h.gender) AS label FROM competition_profile_history h WHERE c.profile_field IS NOT NULL AND h.user_id=m.user_id AND h.changed_at<=c.roster_at ORDER BY h.changed_at DESC,h.revision DESC LIMIT 1) ph ON c.profile_field IS NOT NULL
  LEFT JOIN LATERAL (SELECT value_id FROM group_attribute_choices WHERE attribute_id=c.attribute_id AND user_id=m.user_id
    AND changed_at<=c.roster_at ORDER BY changed_at DESC,change_id DESC LIMIT 1) chosen ON true
  LEFT JOIN LATERAL (SELECT options FROM group_attribute_versions WHERE attribute_id=c.attribute_id AND changed_at<=c.roster_at
    ORDER BY changed_at DESC,version DESC LIMIT 1) av ON true
  LEFT JOIN LATERAL jsonb_array_elements(av.options) opt(item) ON opt.item->>'id'=chosen.value_id AND (opt.item->>'archived')::boolean=false
  LEFT JOIN LATERAL (SELECT SUM(CASE c.balance_by WHEN 'distance' THEN h.distance_m WHEN 'duration' THEN h.duration_sec ELSE 1 END) score
    FROM (SELECT DISTINCT ON (r.training_id) r.day,r.distance_m,r.duration_sec,r.removed FROM training_score_revisions r
      WHERE c.camp_count IS NOT NULL AND r.owner_id=m.user_id AND r.changed_at<=c.roster_at ORDER BY r.training_id,r.version DESC) h
    WHERE NOT h.removed AND h.day >= c.start_day - 28 AND h.day < c.start_day) history ON c.camp_count IS NOT NULL
  WHERE NOT c.inter_group AND (c.directory_company_id IS NULL OR (org.company_id=c.directory_company_id AND org.division_id IS NOT NULL)) AND (NOT c.private OR ca.user_id IS NOT NULL) AND (c.profile_field IS NULL OR ph.label IS NOT NULL) AND (c.attribute_id IS NULL OR opt.item IS NOT NULL)
), ordered AS (SELECT b.*,row_number() OVER(PARTITION BY cid ORDER BY prior_score DESC,user_id)-1 AS pos FROM base b),
assigned AS (SELECT o.*,CASE WHEN camp_count IS NULL THEN NULL WHEN (pos / camp_count)%2=0 THEN pos%camp_count+1 ELSE camp_count-pos%camp_count END AS camp FROM ordered o),
initial AS (SELECT cid,start_day,end_day,metric,aggregation,user_id,
  CASE WHEN camp IS NULL THEN bucket_id ELSE 'camp-'||camp END AS bucket_id,
  CASE WHEN camp IS NULL THEN bucket_name ELSE 'Лагерь '||camp END AS bucket_name FROM assigned
 UNION ALL
 SELECT * FROM (SELECT DISTINCT ON (c.id,m.user_id) c.id,GREATEST(c.start_day,(gg.accepted_at AT TIME ZONE 'Europe/Moscow')::date),c.end_day,c.metric,c.aggregation,m.user_id,CASE WHEN c.shared_directory IS NULL THEN g.id ELSE mapped.bucket->>'id' END,CASE WHEN c.shared_directory IS NULL THEN g.name ELSE mapped.bucket->>'label' END FROM contests c JOIN competing_groups gg ON gg.competition_id=c.id AND gg.accepted_at IS NOT NULL JOIN running_groups g ON g.id=gg.group_id JOIN memberships m ON m.group_id=g.id AND m.joined_at<=GREATEST(c.roster_at,gg.accepted_at) LEFT JOIN LATERAL (SELECT virgin42_directory_bucket(gg.shared_attr,gg.shared_map,m.user_id,GREATEST(c.roster_at,gg.accepted_at),m.joined_at) bucket) mapped ON c.shared_directory IS NOT NULL WHERE c.inter_group AND (c.shared_directory IS NULL OR mapped.bucket IS NOT NULL) AND NOT c.join_only AND (gg.attribute_id IS NULL OR gg.value_id=(SELECT value_id FROM group_attribute_choices WHERE user_id=m.user_id AND attribute_id=gg.attribute_id AND changed_at<=GREATEST(c.roster_at,gg.accepted_at) ORDER BY changed_at DESC,change_id DESC LIMIT 1)) ORDER BY c.id,m.user_id,(g.id=c.group_id) DESC,gg.accepted_at,g.id) AS teams
), admitted AS (SELECT i.* FROM initial i UNION ALL SELECT c.id,GREATEST(c.start_day,e.score_from),c.end_day,c.metric,c.aggregation,e.user_id,e.bucket_id,e.bucket_name FROM competition_entries e JOIN contests c ON c.id=e.competition_id WHERE NOT EXISTS(SELECT 1 FROM initial i WHERE i.cid=c.id AND i.user_id=e.user_id)), eligible AS (
 SELECT a.* FROM admitted a JOIN contests c ON c.id=a.cid WHERE c.participation_roster IS NULL
 UNION ALL SELECT c.id,p.start_day,c.end_day,c.metric,c.aggregation,p.user_id,p.bucket_id,p.bucket_name
 FROM contests c CROSS JOIN LATERAL jsonb_to_recordset(c.participation_roster) p(user_id text,bucket_id text,bucket_name text,start_day date)
), entrants AS (SELECT part.* FROM eligible part WHERE NOT EXISTS(SELECT 1 FROM contest_exclusions ex WHERE ex.contest_id=part.cid AND ex.user_id=part.user_id))`;
export async function freezeParticipation(tx,today=todayInMoscow()) {
  const {rows}=await tx.query(`SELECT c.id FROM group_competitions c WHERE c.metric='participation' AND c.participation_roster IS NULL
    AND NOT c.cancelled AND c.start_day<=$1::date AND (NOT c.inter_group OR 2<=(SELECT count(*) FROM competing_groups g
    WHERE g.competition_id=c.id AND g.accepted_at IS NOT NULL)) ORDER BY c.id FOR UPDATE OF c`,[today]);
  if(!rows.length)return;
  await tx.query(entrants+` UPDATE group_competitions c SET participation_roster=coalesce((
    SELECT jsonb_agg(jsonb_build_object('user_id',user_id,'bucket_id',bucket_id,'bucket_name',bucket_name,'start_day',start_day) ORDER BY user_id)
    FROM entrants e WHERE e.cid=c.id),'[]'::jsonb) FROM contests chosen WHERE c.id=chosen.id`,[JSON.stringify(rows.map(r=>r.id))]);
}
export function scoreLedger(finished) {
  // A late edit or deletion cannot replace the revision that existed at the Moscow finish.
  const historic = `, revisions AS (
    SELECT DISTINCT ON (e.cid,h.training_id) e.cid,h.training_id AS id,h.owner_id,h.day,h.distance_m,h.duration_sec,h.removed
    FROM entrants e JOIN training_score_revisions h ON h.owner_id=e.user_id
      AND h.changed_at<((e.end_day+1)::timestamp AT TIME ZONE 'Europe/Moscow')
    ORDER BY e.cid,h.training_id,h.version DESC)`;
  const source = finished
    ? 'revisions t ON t.cid=e.cid AND t.owner_id=e.user_id AND NOT t.removed'
    : 'trainings t ON t.owner_id=e.user_id AND t.deleted_at IS NULL';
  return {history:finished?historic:'',source};
}
export async function loadRows(tx, ids, today, finished, withoutTrainings = null) {
  const all = new Map(ids.map((id) => [id, []]));
  if (!ids.length) return all;
  const {history,source}=scoreLedger(finished);
  const { rows } = await tx.query(
    entrants +
      history +
      ` SELECT e.cid,e.metric,e.aggregation,e.bucket_id,e.bucket_name,e.user_id,
    `+(withoutTrainings?`coalesce(sum(t.distance_m) FILTER(WHERE t.id<>ALL($3::text[])),0) old_distance,
    coalesce(sum(t.duration_sec) FILTER(WHERE t.id<>ALL($3::text[])),0) old_duration,
    coalesce(sum(t.distance_m) FILTER(WHERE t.duration_sec IS NOT NULL AND t.id<>ALL($3::text[])),0) old_timed,
    count(t.id) FILTER(WHERE t.id<>ALL($3::text[])) old_runs,`:'')+`
    coalesce(sum(t.distance_m),0) distance,coalesce(sum(t.duration_sec),0) duration,
    coalesce(sum(t.distance_m) FILTER(WHERE t.duration_sec IS NOT NULL),0) timed_distance,count(t.id) runs
    FROM entrants e LEFT JOIN ` +
      source +
      ` AND t.day BETWEEN e.start_day AND LEAST(e.end_day,$2::date)
    GROUP BY e.cid,e.metric,e.aggregation,e.bucket_id,e.bucket_name,e.user_id ORDER BY e.cid,e.bucket_id,e.user_id`,
    withoutTrainings?[JSON.stringify(ids),today,withoutTrainings]:[JSON.stringify(ids),today],
  );
  const groups = new Map();
  // Both projections use the same PostgreSQL statement snapshot, including concurrent teammates' runs.
  const projected=withoutTrainings?rows.concat(rows.map(r=>({...r,cid:'before:'+r.cid,distance:r.old_distance,duration:r.old_duration,timed_distance:r.old_timed,runs:r.old_runs}))):rows;
  for (const r of projected) {
    let contest = groups.get(r.cid);
    if (!contest) {
      contest = { metric: r.metric, aggregation: r.aggregation, buckets: new Map() };
      groups.set(r.cid, contest);
    }
    let b = contest.buckets.get(r.bucket_id);
    if (!b) {
      b = {
        id: r.bucket_id,
        name: r.bucket_name,
        memberIds: [],
        distance: 0,
        duration: 0,
        timed: 0,
        runs: 0,
        active: 0,
      };
      contest.buckets.set(r.bucket_id, b);
    }
    b.memberIds.push(r.user_id);
    b.distance += Number(r.distance);
    b.duration += Number(r.duration);
    b.timed += Number(r.timed_distance);
    b.runs += Number(r.runs);
    if (Number(r.runs) > 0) b.active++;
  }
  const fixed=(await tx.query(`SELECT c.id,p.bucket_id,min(p.bucket_name) name,count(*)::int size FROM group_competitions c
    CROSS JOIN LATERAL jsonb_to_recordset(c.participation_roster) p(bucket_id text,bucket_name text)
    WHERE c.metric='participation' AND c.id IN (SELECT jsonb_array_elements_text($1::jsonb)) GROUP BY c.id,p.bucket_id`,[JSON.stringify(ids)])).rows;
  for(const r of withoutTrainings?fixed.concat(fixed.map(v=>({...v,id:'before:'+v.id}))):fixed){
    if(!groups.has(r.id))groups.set(r.id,{metric:'participation',aggregation:'sum',buckets:new Map()});
    const buckets=groups.get(r.id).buckets;
    const b=buckets.get(r.bucket_id)??{id:r.bucket_id,name:r.name,memberIds:[],active:0};
    b.rosterSize=r.size;buckets.set(r.bucket_id,b);
  }
  for (const [cid, contest] of groups) {
    const ranked = [...contest.buckets.values()].map((b) => {
      const divisor =
        contest.aggregation === 'avg_participant'
          ? b.memberIds.length
          : contest.aggregation === 'avg_active'
            ? b.active
            : 1;
      const value =
        contest.metric === 'participation' ? 100*b.active/(b.rosterSize||b.memberIds.length||1) : contest.metric === 'pace'
          ? b.timed
            ? (b.duration * 1000) / b.timed
            : null
          : divisor
            ? b[contest.metric] / divisor
            : 0;
      return { id: b.id, name: b.name, memberIds: b.memberIds, active:b.active, ...(contest.metric==='participation'?{rosterSize:b.rosterSize??b.memberIds.length}:{}), value };
    });
    all.set(cid, rankRows(ranked, contest.metric));
  }
  return all;
}
export async function trainingImpact(tx,owner,trainingIds,today=todayInMoscow()){
 if(!trainingIds.length)return [];
 const candidates=(await tx.query(`SELECT c.id,c.title,c.metric FROM group_competitions c WHERE NOT c.cancelled AND c.archived_at IS NULL
   AND c.challenge_mode='classic' AND $2::date BETWEEN c.start_day AND c.end_day AND (c.inter_group OR c.attribute_id IS NOT NULL
   OR c.camp_count IS NOT NULL OR c.profile_field IS NOT NULL OR c.directory_company_id IS NOT NULL)
   AND (NOT c.inter_group OR 2<=(SELECT count(*) FROM competing_groups g WHERE g.competition_id=c.id AND g.accepted_at IS NOT NULL))
   AND `+visibleContest('c','$1')+' ORDER BY c.end_day,c.title,c.id',[owner,today])).rows;
 if(!candidates.length)return [];
 const valid=(await tx.query(entrants+` SELECT DISTINCT e.cid FROM entrants e JOIN trainings t ON t.owner_id=e.user_id AND t.id=ANY($3::text[])
   AND t.deleted_at IS NULL AND t.day BETWEEN e.start_day AND e.end_day WHERE e.user_id=$2`,[JSON.stringify(candidates.map(c=>c.id)),owner,trainingIds])).rows.map(r=>r.cid);
 const score=await loadRows(tx,valid,today,false,trainingIds);
 return candidates.filter(c=>valid.includes(c.id)).flatMap(c=>{
   const after=score.get(c.id)??[],before=score.get('before:'+c.id)??[],own=after.find(r=>r.memberIds.includes(owner));
   if(!own)return [];
   const prior=before.find(r=>r.id===own.id);
   const margin=(rows,row)=>{
     const rival=rows.find(r=>r.id!==own.id&&r.value!=null);
     return row?.value==null||!rival?null:(row.value-rival.value)*(c.metric==='pace'?-1:1);
   };
   return [{id:c.id,title:c.title,metric:c.metric,team:own.name,before:prior?.value??null,after:own.value,
     marginBefore:margin(before,prior),marginAfter:margin(after,own),rank:own.rank}];
 });
}
async function challengeResults(tx,ids,today,finished){const result=new Map();if(!ids.length)return result;const history=finished?", latest AS (SELECT DISTINCT ON(e.cid,h.training_id) e.cid,h.training_id,h.owner_id,h.day,h.distance_m,h.duration_sec,h.removed FROM entrants e JOIN training_score_revisions h ON h.owner_id=e.user_id AND h.changed_at<(e.end_day+1)::timestamp AT TIME ZONE 'Europe/Moscow' ORDER BY e.cid,h.training_id,h.version DESC)":'';const source=finished?'latest t ON t.cid=e.cid AND t.owner_id=e.user_id AND NOT t.removed':'trainings t ON t.owner_id=e.user_id AND t.deleted_at IS NULL';const q=entrants+history+`, daily AS (SELECT e.cid,CASE WHEN c.challenge_mode='shared' THEN '*' ELSE e.bucket_id END bucket,t.day,sum(CASE c.metric WHEN 'runs' THEN 1 WHEN 'distance' THEN t.distance_m ELSE coalesce(t.duration_sec,0) END) v FROM entrants e JOIN contests c ON c.id=e.cid JOIN `+source+` AND t.day BETWEEN e.start_day AND LEAST(e.end_day,$2::date) GROUP BY 1,2,3),progress AS (SELECT *,sum(v) OVER(PARTITION BY cid,bucket ORDER BY day) total FROM daily) SELECT p.cid,bucket,min(day) FILTER(WHERE total>=c.target)::text reached,max(total) actual FROM progress p JOIN contests c ON c.id=p.cid GROUP BY p.cid,p.bucket ORDER BY p.cid,reached NULLS LAST,bucket`;for(const r of (await tx.query(q,[JSON.stringify(ids),today])).rows){const s=result.get(r.cid)??{actual:0,winners:[],reached:null};s.actual+=Number(r.actual);if(r.reached&&(!s.reached||r.reached===s.reached)){s.reached=r.reached;if(r.bucket!=='*')s.winners.push(r.bucket)}result.set(r.cid,s)}return result;}
export async function contestStarts(db,today=todayInMoscow()){await db.transaction(async tx=>{await freezeParticipation(tx,today);const starts=(await tx.query("INSERT INTO contest_signals(contest_id,kind) SELECT c.id,'start' FROM group_competitions c WHERE NOT cancelled AND $1::date BETWEEN start_day AND end_day AND (NOT inter_group OR 2<=(SELECT count(*) FROM competing_groups g WHERE g.competition_id=c.id AND g.accepted_at IS NOT NULL)) ON CONFLICT DO NOTHING RETURNING contest_id",[today])).rows;for(const r of starts)await tx.query(entrants+" INSERT INTO notices(owner_id,kind,title,body,group_id) SELECT DISTINCT e.user_id,'contest.start','Соревнование началось',c.title,c.group_id FROM entrants e JOIN contests c ON c.id=e.cid",[JSON.stringify([r.contest_id])]);});}
export async function finalizeCompetitions(db, actor, today) {
  const due = `SELECT c.id FROM group_competitions c
    WHERE c.end_day<$1::date AND c.final_rows IS NULL`;
  if (!(await first(db, due + ' LIMIT 1', [today]))) return;
  await db.transaction(async (tx) => {
    await freezeParticipation(tx,today);
    const ids = (await tx.query(due + ' ORDER BY c.id FOR UPDATE OF c', [today])).rows.map(
      (r) => r.id,
    );
    const results = await loadRows(tx, ids, today, true);
    const challengeIds=(await tx.query("SELECT id FROM group_competitions c WHERE c.id IN(SELECT jsonb_array_elements_text($1::jsonb)) AND NOT cancelled AND challenge_mode<>'classic' AND (NOT inter_group OR 2<=(SELECT count(*) FROM competing_groups WHERE competition_id=c.id AND accepted_at IS NOT NULL))",[JSON.stringify(ids)])).rows.map(x=>x.id);const modes=await challengeResults(tx,challengeIds,today,true);
    for (const [id, rows] of results){
      await tx.query(
        'UPDATE group_competitions SET final_rows=$2::jsonb,challenge_result=$3::jsonb,finalized_at=clock_timestamp() WHERE id=$1 AND final_rows IS NULL',
        [id, JSON.stringify(rows),JSON.stringify(modes.get(id)??null)],
      );
      const c=await first(tx,'SELECT c.*, (SELECT count(*)::int FROM competing_groups g WHERE g.competition_id=c.id AND g.accepted_at IS NOT NULL) teams FROM group_competitions c WHERE c.id=$1',[id]);if(c.cancelled||(c.inter_group&&c.teams<2))continue;const m=modes.get(id),winners=c.challenge_mode==='first'?rows.filter(r=>m?.winners.includes(r.id)):rows.filter(r=>r.rank===1&&r.active>0&&r.value!=null);const result=c.challenge_mode==='shared'?(m?.reached?'Команда достигла общей цели!':'Общая цель в этот раз не достигнута.'):winners.length?'Первое место — '+winners.slice(0,8).map(w=>w.name).join(', ')+'. Поздравляем!':'Победитель не определён.';const message='Итоги «'+c.title+'». '+result;if(!c.private)await tx.query("INSERT INTO messages(id,group_id,topic,author_id,body) VALUES($1,$2,'competition',$3,$4) ON CONFLICT DO NOTHING",['finish-'+id,c.group_id,c.author_id,message]);await tx.query(entrants+" INSERT INTO notices(owner_id,kind,title,body,group_id) SELECT DISTINCT user_id,'contest.finish','Итоги соревнования',$2,$3 FROM entrants",[JSON.stringify([id]),message,c.group_id]);}
  });
}
export async function entryDirectories(tx,owner,ids){
 if(!ids.length)return [];
 const {rows}=await tx.query(`WITH bindings AS (
   SELECT c.id,c.group_id,c.attribute_id,NULL::jsonb mapping,true host FROM group_competitions c WHERE NOT c.inter_group AND c.shared_directory IS NOT NULL
   UNION ALL SELECT c.id,g.group_id,g.shared_attr,g.shared_map,g.group_id=c.group_id FROM group_competitions c JOIN competing_groups g ON g.competition_id=c.id
   WHERE c.inter_group AND c.shared_directory IS NOT NULL AND g.accepted_at IS NOT NULL)
   SELECT b.*,a.options local_options,c.shared_directory,choice.value_id FROM bindings b JOIN memberships m ON m.group_id=b.group_id AND m.user_id=$2
   JOIN group_attributes a ON a.id=b.attribute_id AND NOT a.archived AND NOT a.moderation_blocked JOIN group_competitions c ON c.id=b.id
   LEFT JOIN LATERAL(SELECT h.value_id FROM group_attribute_choices h WHERE h.user_id=$2 AND h.attribute_id=a.id AND h.changed_at>=m.joined_at ORDER BY h.change_id DESC LIMIT 1)choice ON true
   WHERE b.id IN (SELECT jsonb_array_elements_text($1::jsonb)) ORDER BY b.host DESC,b.group_id`,[JSON.stringify(ids),owner]);
 return rows.map(r=>{
   const options=r.local_options.filter(o=>!o.archived).flatMap(o=>{
     const canonical=r.mapping?r.mapping[o.id]:r.shared_directory.options.find(v=>v.id===o.id);
     return canonical?[{id:canonical.id,label:canonical.label,localId:o.id}]:[];
   });
   return {id:r.id,group_id:r.group_id,attribute_id:r.attribute_id,options,selected:options.find(o=>o.localId===r.value_id)?.id??null};
 });
}
export async function competitionsFor(tx, actor, today, selectedGroup=null) {
  const { rows } = await tx.query(
    `SELECT c.id,c.group_id,c.title,(c.participation_roster IS NOT NULL) roster_locked,c.private,c.author_id,c.invite_code,c.badge,c.shared_directory,c.profile_field,c.metric,c.aggregation,c.attribute_id,a.name attribute_name,(SELECT v.options FROM group_attribute_versions v WHERE v.attribute_id=c.attribute_id AND v.changed_at<=c.roster_at ORDER BY v.version DESC LIMIT 1) bucket_options,
    c.archived_at,c.directory_company_id,c.directory_company_name,c.start_day::text AS start,c.end_day::text AS end,c.final_rows,c.target,c.camp_count,c.balance_by,c.inter_group,c.challenge_mode,c.join_only,c.mid_exit,c.cancelled,c.challenge_result,g.name AS group_name,creator.name AS organizer_name,to_char(c.created_at AT TIME ZONE 'Europe/Moscow','YYYY-MM-DD HH24:MI') AS created_moscow
    FROM group_competitions c JOIN running_groups g ON g.id=c.group_id JOIN accounts creator ON creator.id=c.author_id
    LEFT JOIN group_attributes a ON a.id=c.attribute_id WHERE ${visibleContest('c','$1')} AND ($2::text IS NULL OR c.group_id=$2 OR EXISTS(SELECT 1 FROM competing_groups cg WHERE cg.competition_id=c.id AND cg.group_id=$2 AND cg.accepted_at IS NOT NULL AND cg.declined_at IS NULL)) ORDER BY c.start_day DESC,c.created_at DESC,c.id`,
    [actor,selectedGroup],
  );
  const bindings=await entryDirectories(tx,actor,rows.filter(c=>c.shared_directory).map(c=>c.id));
  const teams=(await tx.query("SELECT gg.*,g.name FROM competing_groups gg JOIN running_groups g ON g.id=gg.group_id WHERE gg.competition_id IN (SELECT jsonb_array_elements_text($1::jsonb)) ORDER BY g.name",[JSON.stringify(rows.map(c=>c.id))])).rows;
  const live = await loadRows(
    tx,
    rows.filter((c) => c.end >= today).map((c) => c.id),
    today,
    false,
  );
  const milestones=await challengeResults(tx,rows.filter(c=>!c.cancelled&&c.challenge_mode!=='classic'&&c.end>=today&&(!c.inter_group||teams.filter(t=>t.competition_id===c.id&&t.accepted_at).length>=2)).map(c=>c.id),today,false);
  return rows.map((c) => {
    const standings=(c.cancelled||(c.inter_group&&teams.filter(t=>t.competition_id===c.id&&t.accepted_at).length<2))?[]:(c.final_rows??live.get(c.id)??[]);
    return {
      id: c.id,
      title: c.title,rosterLocked:c.roster_locked,...(selectedGroup?{organizerName:c.organizer_name,createdMoscow:c.created_moscow}:{}),sharedDirectory:c.shared_directory??undefined,entryDirectories:c.shared_directory?bindings.filter(b=>b.id===c.id).map(b=>({groupId:b.group_id,selected:b.selected,options:b.options.map(({id,label})=>({id,label}))})):undefined,private:c.private,ownerId:c.author_id,inviteCode:c.invite_code,
      directoryCompanyId:c.directory_company_id??undefined,directoryCompanyName:c.directory_company_name??undefined,profileField:c.profile_field??undefined,badge:c.badge??undefined,groupId: c.group_id,challengeMode:c.challenge_mode,joinOnly:c.join_only,midExit:c.mid_exit,cancelled:c.cancelled,archived:!!c.archived_at,phase:c.archived_at?'archived':c.cancelled?'cancelled':c.end<today?'finished':c.inter_group&&teams.filter(t=>t.competition_id===c.id&&t.accepted_at).length<2?'pending':c.start>today?'scheduled':'active',challengeResult:c.challenge_result??milestones.get(c.id),
      bucketOptions:c.shared_directory?undefined:c.bucket_options?.filter(o=>!o.archived).map(o=>({id:o.id,name:o.label})),
      groupName:c.group_name,teams:teams.filter(t=>t.competition_id===c.id).map(t=>({id:t.group_id,name:t.name,accepted:!!t.accepted_at,declined:!!t.declined_at})),
      groupIds: c.inter_group?teams.filter(t=>t.competition_id===c.id&&t.accepted_at).map(t=>t.group_id):[c.group_id],
      scope: c.inter_group?'inter':'intra',
      basis: c.shared_directory || c.attribute_id || c.camp_count || c.profile_field || c.directory_company_id ? 'team' : 'participants',
      target: c.target,
      campCount: c.camp_count,
      balanceBy: c.balance_by,
      attributeName: c.attribute_name ?? undefined,
      metric: c.metric,
      aggregation: c.aggregation,
      start: c.start,
      end: c.end,
      enrolled:standings.some(r=>r.memberIds.includes(actor)),
      standings:c.start>today?[]:standings,
      prestartTeams:c.start>today&&(c.inter_group||c.shared_directory||c.attribute_id||c.camp_count||c.profile_field||c.directory_company_id)?standings.map(r=>({id:r.id,name:r.name,own:r.memberIds.includes(actor)})):undefined,
      memberSnapshots: { [c.group_id]: standings.flatMap((r) => r.memberIds) },
    };
  });
}
export async function joinCompetition(tx,owner,c,today=todayInMoscow()){
 const cid=recordId(c.id),contest=await first(tx,'SELECT *,end_day::text AS end FROM group_competitions WHERE id=$1 FOR UPDATE',[cid]);requireValue(contest&&(await first(tx,'SELECT 1 FROM group_competitions c WHERE c.id=$1 AND '+visibleContest('c','$2'),[cid,owner]) || (c.type==='competition.team'&&await first(tx,'SELECT 1 FROM competing_groups g JOIN memberships m ON m.group_id=g.group_id AND m.user_id=$3 AND m.is_admin WHERE g.competition_id=$1 AND g.group_id=$2 AND g.accepted_at IS NULL AND g.declined_at IS NULL',[cid,recordId(c.groupId),owner]))),'Соревнование не найдено',404);requireValue(!await first(tx,'SELECT 1 FROM contest_exclusions WHERE contest_id=$1 AND user_id=$2',[cid,owner]),'Участие закрыто владельцем',403);requireValue(contest.end>=today&&!contest.cancelled&&!contest.archived_at&&!contest.final_rows,'Соревнование завершилось',409);
 if(c.type==='competition.cancel'){await requireAdmin(tx,owner,contest.group_id);requireValue(today<new Date(contest.start_day).toISOString().slice(0,10),'Отменить можно до старта',409);await tx.query('UPDATE group_competitions SET cancelled=true WHERE id=$1',[cid]);await audit(tx,cid,contest.group_id,owner,'cancel');return}
 if(c.type==='competition.team'){requireValue(contest.inter_group,'Это личный зачёт');const gid=recordId(c.groupId);await requireAdmin(tx,owner,gid);const old=await first(tx,'SELECT * FROM competing_groups WHERE competition_id=$1 AND group_id=$2',[cid,gid]);if(c.decline===true){requireValue(!contest.participation_roster||!old?.accepted_at,'Состав зафиксирован на старте',409);requireValue(old&&gid!==contest.group_id,'Группы нет в приглашении');if(old.accepted_at)requireValue(await first(tx,'SELECT 1 FROM group_competitions WHERE id=$1 AND ($2::date<start_day OR (mid_exit AND $2::date<=(start_day+((end_day-start_day)/2))))',[cid,today]),'Период выхода завершён',409);await tx.query('UPDATE competing_groups SET accepted_at=NULL,declined_at=now() WHERE competition_id=$1 AND group_id=$2',[cid,gid]);await tx.query('DELETE FROM competition_entries WHERE competition_id=$1 AND (bucket_id=$2 OR source_group=$2)',[cid,gid]);await audit(tx,cid,gid,owner,old.accepted_at?'withdrawn':'declined');return}if(old?.accepted_at)return;requireValue(!contest.participation_roster,'Состав зафиксирован на старте',409);requireValue(!contest.shared_directory||!c.teamAttributeId,'В этом зачёте команда делится по справочнику');const mapping=contest.shared_directory?await bindDirectory(tx,owner,gid,contest.shared_directory,c.localDirectoryId):null;const [attr,v]=await teamFilter(tx,gid,c);await tx.query('INSERT INTO competing_groups(competition_id,group_id,accepted_at,attribute_id,value_id) VALUES($1,$2,now(),$3,$4) ON CONFLICT(competition_id,group_id) DO UPDATE SET accepted_at=excluded.accepted_at,declined_at=NULL,attribute_id=excluded.attribute_id,value_id=excluded.value_id',[cid,gid,attr,v]);if(mapping)await tx.query('UPDATE competing_groups SET shared_attr=$3,shared_map=$4::jsonb WHERE competition_id=$1 AND group_id=$2',[cid,gid,...mapping]);await audit(tx,cid,gid,owner,'accepted');await tx.query("INSERT INTO notices(owner_id,kind,title,body,group_id) VALUES($1,'contest.accept','Группа подтвердила участие',$2,$3)",[contest.author_id,contest.title,gid]);return}
 const rows=(await loadRows(tx,[cid],today,false)).get(cid);if(rows.some(r=>r.memberIds.includes(owner)))return;
 requireValue(!contest.participation_roster,'Состав зафиксирован на старте',409);
 let id=owner,name=(await first(tx,'SELECT name FROM accounts WHERE id=$1',[owner])).name;
 let sourceGroup=null;
 if(contest.shared_directory){
  if(c.directoryOptionId){
    const choices=await entryDirectories(tx,owner,[cid]);
    const binding=choices.find(v=>!c.asGroup||v.group_id===c.asGroup);
    const option=binding?.options.find(o=>o.id===c.directoryOptionId);
    requireValue(option,'Выбери доступную сторону своей группы',403);
    await chooseAttribute(tx,owner,{id:binding.attribute_id,valueId:option.localId});
    c={...c,asGroup:binding.group_id};
  }
  const bucket=contest.inter_group?await first(tx,`SELECT t.group_id AS gid,b.v FROM competing_groups t JOIN memberships m ON m.group_id=t.group_id AND m.user_id=$2 CROSS JOIN LATERAL(SELECT virgin42_directory_bucket(t.shared_attr,t.shared_map,$2,clock_timestamp(),m.joined_at) v)b WHERE t.competition_id=$1 AND t.accepted_at IS NOT NULL AND ($3::text IS NULL OR t.group_id=$3) AND b.v IS NOT NULL ORDER BY (t.group_id=$4) DESC,t.accepted_at,t.group_id LIMIT 1`,[cid,owner,c.asGroup?recordId(c.asGroup):null,contest.group_id]):await first(tx,`SELECT m.group_id gid,virgin42_directory_bucket($3,$4::jsonb,$2,clock_timestamp(),m.joined_at) v FROM memberships m WHERE m.group_id=$1 AND m.user_id=$2`,[contest.group_id,owner,contest.attribute_id,JSON.stringify(Object.fromEntries(contest.shared_directory.options.map(o=>[o.id,o])))]);
 requireValue(bucket?.v,'Выбери значение справочника в профиле участвующей группы',403);id=bucket.v.id;name=bucket.v.label;sourceGroup=bucket.gid;
 }
 if(!contest.shared_directory&&contest.inter_group&&c.asGroup){const team=await first(tx,'SELECT g.name,gg.attribute_id,gg.value_id FROM competing_groups gg JOIN running_groups g ON g.id=gg.group_id JOIN memberships m ON m.group_id=g.id AND m.user_id=$3 WHERE gg.competition_id=$1 AND g.id=$2 AND gg.accepted_at IS NOT NULL',[cid,recordId(c.asGroup),owner]);requireValue(team,'Можно выступать только за свою подтвердившую группу',403);if(team.attribute_id)requireValue((await first(tx,'SELECT value_id FROM group_attribute_choices WHERE attribute_id=$1 AND user_id=$2 ORDER BY changed_at DESC,change_id DESC LIMIT 1',[team.attribute_id,owner]))?.value_id===team.value_id,'Для этой команды выбран другой состав',403);id=c.asGroup;name=team.name}
 if(contest.directory_company_id){const q=await first(tx,`SELECT x.division_id,x.division_name FROM memberships m JOIN LATERAL (SELECT * FROM group_organization_choices h WHERE h.user_id=m.user_id AND h.group_id=m.group_id AND h.changed_at>=m.joined_at ORDER BY h.revision DESC LIMIT 1)x ON true JOIN org_directory d ON d.id=x.division_id AND d.company_id=x.company_id AND NOT d.archived WHERE m.group_id=$1 AND m.user_id=$2 AND x.company_id=$3`,[contest.group_id,owner,contest.directory_company_id]);requireValue(q,'Выбери своё подразделение этой компании в группе',403);name=q.division_name;id=q.division_id}
 if(contest.profile_field){const p=await first(tx,"SELECT label,'profile-'||md5(lower($2||':'||label)) AS id FROM (SELECT virgin42_camp_label($2,region,company,division,gender) label FROM accounts WHERE id=$1) profile",[owner,contest.profile_field]);requireValue(p?.label,'Заполни в профиле поле, по которому идёт зачёт');name=p.label;id=p.id}
 if(contest.camp_count){const counts=Array.from({length:contest.camp_count},(_,i)=>({i:i+1,n:rows.find(r=>r.id==='camp-'+(i+1))?.memberIds.length??0}));const picked=counts.sort((a,b)=>a.n-b.n||a.i-b.i)[0].i;id='camp-'+picked;name='Лагерь '+picked}
 else if(contest.attribute_id&&!contest.shared_directory){const opts=(await first(tx,'SELECT options FROM group_attribute_versions WHERE attribute_id=$1 AND changed_at<=$2 ORDER BY version DESC LIMIT 1',[contest.attribute_id,contest.roster_at]))?.options??[];const opt=opts.find(o=>o.id===c.bucketId&&!o.archived);requireValue(opt,'Выбери лагерь для участия');id=opt.id;name=opt.label}
 await tx.query('INSERT INTO competition_entries(competition_id,user_id,bucket_id,bucket_name,score_from,source_group) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING',[cid,owner,id,name,today,sourceGroup]);
}

export async function contestRoster(db,id){return (await db.query(entrants+' SELECT DISTINCT a.id,a.name FROM entrants e JOIN accounts a ON a.id=e.user_id ORDER BY a.name,a.id',[JSON.stringify([id])])).rows}
