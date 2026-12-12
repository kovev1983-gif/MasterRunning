import { checkedBadge } from './sport-art.mjs';
import { requireAdmin, createCompetition, audit } from './competitions.mjs';
import { visibleContest } from './club-access.mjs';
import { choice, integer, recordId, requireValue, string } from './validation.mjs';
import { todayInMoscow } from '../src/domain/analytics.ts';

const one = async (db, sql, params) => (await db.query(sql, params)).rows[0];
const selectDraft = 'SELECT d.id,d.group_id AS "groupId",d.form,d.version FROM competition_drafts d JOIN memberships m ON m.group_id=d.group_id AND m.user_id=d.author_id AND m.is_admin WHERE d.id=$1 AND d.author_id=$2';
const idList = (v, max) => {
  requireValue(Array.isArray(v) && v.length <= max, 'Проверь выбранный состав');
  return [...new Set(v.map(recordId))];
};

function cleanForm(f) {
  requireValue(f && typeof f==='object' && !Array.isArray(f),'Проверь поля черновика');
  const form = {};
  for (const [k,max] of [['title',80],['start',10],['end',10],['goal',32],['filter',172]]) form[k]=string(f[k],max,'Проверь поле черновика',true);
  form.metric=choice(f.metric,['distance','duration','pace','runs','participation'],'Проверь показатель');
  form.mode=choice(f.mode,['classic','shared','first'],'Проверь формат');
  form.aggregation=choice(f.aggregation,['sum','avg_participant','avg_active'],'Проверь зачёт');
  form.basis=['participants','balanced','organization','profile:region','profile:gender','profile:division','profile:company'].includes(f.basis)?f.basis:recordId(f.basis);
  if(f.directoryCompanyId)form.directoryCompanyId=recordId(f.directoryCompanyId);
  form.balanceBy=choice(f.balanceBy,['distance','duration','runs'],'Проверь показатель баланса');
  form.campCount=integer(f.campCount,2,8,'Выбери от 2 до 8 лагерей');
  form.invited=idList(f.invited,100);
  form.selected=f.selected==null?null:idList(f.selected,10000);
  for (const k of ['inter','privateContest','joinOnly','midExit']) {
    requireValue(typeof f[k]==='boolean','Проверь параметры черновика');form[k]=f[k];
  }
  if(f.badge!=null) {
    const b=checkedBadge(f.badge);
    form.badge={kind:b.kind,value:b.photo?'data:image/jpeg;base64,'+b.photo.toString('base64'):b.value};
  }
  return form;
}

export async function draftList(db,actor) {
  return (await db.query(`SELECT d.id,d.group_id AS "groupId",d.form->>'title' AS title, (d.form->>'inter')::boolean AS inter,d.version,d.updated_at AS "updatedAt" FROM competition_drafts d JOIN memberships m ON m.group_id=d.group_id AND m.user_id=d.author_id AND m.is_admin WHERE d.author_id=$1 ORDER BY d.updated_at DESC,d.id`,[actor])).rows;
}
export async function getDraft(db,actor,id) {
  const d=await one(db,selectDraft,[recordId(id),actor]);
  requireValue(d,'Черновик не найден',404);return d;
}
async function lockDraft(tx,actor,id,version) {
  const d=await one(tx,selectDraft+' FOR UPDATE OF d',[recordId(id),actor]);
  requireValue(d,'Черновик не найден',404);
  requireValue(d.version===version,'Черновик уже изменён. Открой его заново',409);
  return d;
}
export async function saveDraft(tx,actor,c) {
  const id=recordId(c.id),gid=recordId(c.groupId);
  await requireAdmin(tx,actor,gid);
  const form=JSON.stringify(cleanForm(c.form));
  if(c.version===0) {
    requireValue(!await one(tx,'SELECT 1 FROM group_competitions WHERE id=$1',[id]),'Соревнование уже опубликовано',409);
    const inserted=await one(tx,'INSERT INTO competition_drafts(id,author_id,group_id,form) VALUES($1,$2,$3,$4::jsonb) ON CONFLICT DO NOTHING RETURNING id',[id,actor,gid,form]);
    requireValue(inserted,'Черновик уже существует. Открой его заново',409);
  } else {
    await lockDraft(tx,actor,id,c.version);
    await tx.query('UPDATE competition_drafts SET group_id=$2,form=$3::jsonb,version=version+1,updated_at=clock_timestamp() WHERE id=$1',[id,gid,form]);
  }
}
export async function discardDraft(tx,actor,c) {
  await lockDraft(tx,actor,c.id,c.version);
  await tx.query('DELETE FROM competition_drafts WHERE id=$1 AND author_id=$2',[c.id,actor]);
}
export async function publishCompetition(tx,actor,c) {
  if(c.draftVersion!=null) await lockDraft(tx,actor,c.id,c.draftVersion);
  else requireValue(!await one(tx,'SELECT 1 FROM competition_drafts WHERE id=$1',[recordId(c.id)]),'Публикация черновика требует актуальной версии',409);
  await createCompetition(tx,actor,c);
  if(c.draftVersion!=null) {
    await audit(tx,c.id,c.groupId,actor,'publish_draft');
    await tx.query('DELETE FROM competition_drafts WHERE id=$1 AND author_id=$2',[c.id,actor]);
  }
}
export async function archiveCompetition(tx,actor,c,today=todayInMoscow()) {
  const row=await one(tx,'SELECT c.group_id,c.end_day::text AS end,c.cancelled,c.archived_at FROM group_competitions c WHERE c.id=$1 AND '+visibleContest('c','$2')+' FOR UPDATE OF c',[recordId(c.id),actor]);
  requireValue(row,'Соревнование не найдено',404);
  await requireAdmin(tx,actor,row.group_id);
  requireValue(row.cancelled || row.end<today,'В архив можно перенести завершённое или отменённое соревнование',409);
  if(row.archived_at)return;
  await tx.query('UPDATE group_competitions SET archived_at=clock_timestamp() WHERE id=$1',[c.id]);
  await audit(tx,c.id,row.group_id,actor,'archived');
}
export async function contestHistory(db,actor,id,before) {
  const row=await one(db,'SELECT c.group_id FROM group_competitions c WHERE c.id=$1 AND '+visibleContest('c','$2'),[recordId(id),actor]);
  requireValue(row,'Соревнование не найдено',404);
  const member=await one(db,'SELECT is_admin FROM memberships WHERE group_id=$1 AND user_id=$2',[row.group_id,actor]);
  requireValue(member?.is_admin,'История доступна организаторам',403);
  const cap=before==null?null:String(before);
  requireValue(cap===null||/^[1-9][0-9]{0,17}$/.test(cap),'Некорректная страница истории');
  const rows=(await db.query(`SELECT h.id::text AS id,h.action,h.at,a.name AS actor,g.name AS "groupName" FROM contest_audit h LEFT JOIN accounts a ON a.id=h.actor_id LEFT JOIN running_groups g ON g.id=h.group_id WHERE h.contest_id=$1 AND ($2::bigint IS NULL OR h.id<$2::bigint) ORDER BY h.id DESC LIMIT 31`,[id,cap])).rows;
  return {items:rows.slice(0,30),next:rows.length>30?rows[29].id:null};
}
export async function teamInbox(db,actor,today) {
  return (await db.query(`SELECT c.id,c.title,c.shared_directory AS "sharedDirectory",c.group_id AS "organizerId",org.name AS organizer,g.group_id AS "teamId",t.name AS team FROM competing_groups g JOIN group_competitions c ON c.id=g.competition_id JOIN running_groups org ON org.id=c.group_id JOIN running_groups t ON t.id=g.group_id JOIN memberships m ON m.group_id=g.group_id AND m.user_id=$1 AND m.is_admin WHERE g.accepted_at IS NULL AND g.declined_at IS NULL AND c.inter_group AND NOT c.cancelled AND c.archived_at IS NULL AND c.end_day>=$2::date AND NOT EXISTS(SELECT 1 FROM contest_exclusions x WHERE x.contest_id=c.id AND x.user_id=$1) ORDER BY c.created_at DESC,c.id,g.group_id`,[actor,today])).rows.map(({sharedDirectory,...r})=>sharedDirectory?{...r,sharedDirectory}:r);
}

export async function inviteTeam(tx,actor,c,today=todayInMoscow()){
  const id=recordId(c.id),gid=recordId(c.groupId);
  const contest=await one(tx,'SELECT c.group_id,c.title,c.inter_group,c.end_day::text AS end,c.cancelled,c.archived_at FROM group_competitions c WHERE c.id=$1 AND '+visibleContest('c','$2')+' FOR UPDATE OF c',[id,actor]);
  requireValue(contest,'Соревнование не найдено',404);
  await requireAdmin(tx,actor,contest.group_id);
  requireValue(contest.inter_group&&gid!==contest.group_id,'Выбери другую команду для межгруппового соревнования');
  requireValue(!contest.cancelled&&!contest.archived_at&&contest.end>=today,'Приглашения закрыты',409);
  requireValue(await one(tx,'SELECT 1 FROM running_groups g WHERE g.id=$1 AND (NOT g.private OR EXISTS(SELECT 1 FROM memberships m WHERE m.group_id=g.id AND m.user_id=$2))',[gid,actor]),'Группа недоступна',404);
  const old=await one(tx,'SELECT accepted_at,declined_at FROM competing_groups WHERE competition_id=$1 AND group_id=$2',[id,gid]);
  if(old&&!old.declined_at)return;
  await tx.query('INSERT INTO competing_groups(competition_id,group_id) VALUES($1,$2) ON CONFLICT(competition_id,group_id) DO UPDATE SET accepted_at=NULL,declined_at=NULL,attribute_id=NULL,value_id=NULL',[id,gid]);
  await audit(tx,id,gid,actor,old?'reinvited':'invited');
  await tx.query("INSERT INTO notices(owner_id,kind,title,body,group_id) SELECT user_id,'contest.invite','Группу приглашают в соревнование',$2,$1 FROM memberships WHERE group_id=$1 AND is_admin",[gid,contest.title]);
}
