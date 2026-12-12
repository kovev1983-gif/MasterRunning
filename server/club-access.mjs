import {entryDirectories} from './competitions.mjs';
import {todayInMoscow} from '../src/domain/analytics.ts';
import { recordId, requireValue, string, token } from './validation.mjs';
const one = async (tx, q, p) => (await tx.query(q, p)).rows[0];
export function visibleContest(c, a) {
  return (
    '(('+c+'.directory_company_id IS NULL OR EXISTS(SELECT 1 FROM memberships host WHERE host.group_id='+c+'.group_id AND host.user_id='+a+')) AND (NOT ' +
    c +
    '.private OR ((' +
    c +
    '.author_id=' +
    a +
    ' OR EXISTS(SELECT 1 FROM contest_access ca WHERE ca.contest_id=' +
    c +
    '.id AND ca.user_id=' +
    a +
    ') OR EXISTS(SELECT 1 FROM competing_groups cg JOIN memberships gm ON gm.group_id=cg.group_id WHERE cg.competition_id=' +
    c +
    '.id AND cg.declined_at IS NULL AND gm.user_id=' +
    a +
    ' AND cg.accepted_at IS NOT NULL)) AND NOT EXISTS(SELECT 1 FROM contest_exclusions ce WHERE ce.contest_id=' +
    c +
    '.id AND ce.user_id=' +
    a +
    '))))'
  );
}
export {enterGroup as enrollGroup} from './group-requests.mjs';
export async function contestPreview(db, code,owner=null) {
  const v = await one(
    db,
    'SELECT c.id,c.title,c.private,c.shared_directory,c.participation_roster IS NOT NULL roster_locked,c.cancelled,c.archived_at,c.end_day::text AS end_day,(SELECT options FROM group_attribute_versions WHERE attribute_id=c.attribute_id AND changed_at<=c.roster_at ORDER BY version DESC LIMIT 1) AS buckets FROM group_competitions c WHERE c.invite_code=$1',
    [string(code, 96, 'Проверь ссылку')],
  );
  requireValue(v, 'Ссылка недействительна', 404);
  return {
    id: v.id,
    title: v.title,
    closed: !!v.cancelled||!!v.archived_at||v.end_day<todayInMoscow(),
    private: v.private,
    ...(v.shared_directory?{shared:true,directories:owner?(await entryDirectories(db,owner,[v.id])).map(b=>({groupId:b.group_id,selected:b.selected,options:b.options.map(({id,label})=>({id,label}))})):[]}:{}),
    rosterLocked:v.roster_locked,
    options: (v.buckets ?? []).filter((x) => !x.archived).map((x) => ({ id: x.id, name: x.label })),
  };
}
export async function openContestInvite(tx, owner, code) {
  const c = await one(
    tx,
    'SELECT id,private,group_id,directory_company_id FROM group_competitions WHERE invite_code=$1 FOR UPDATE',
    [string(code, 96, 'Проверь ссылку')],
  );
  requireValue(c, 'Ссылка недействительна', 404);
  if(c.directory_company_id)requireValue(await one(tx,'SELECT 1 FROM memberships WHERE group_id=$1 AND user_id=$2',[c.group_id,owner]),'Этот зачёт доступен участникам группы',403);
  requireValue(
    !(await one(tx, 'SELECT 1 FROM contest_exclusions WHERE contest_id=$1 AND user_id=$2', [
      c.id,
      owner,
    ])),
    'Участие закрыто владельцем',
    403,
  );
  await tx.query(
    'INSERT INTO contest_access(contest_id,user_id) VALUES($1,$2) ON CONFLICT DO NOTHING',
    [c.id, owner],
  );
  return c.id;
}
export async function moderate(tx, owner, c) {
  const group = c.type.startsWith('group.'),
    id = recordId(c.id),
    u = recordId(c.userId);
  const rec = await one(
    tx,
    group
      ? 'SELECT owner_id AS owner FROM running_groups WHERE id=$1 FOR UPDATE'
      : 'SELECT author_id AS owner FROM group_competitions WHERE id=$1 FOR UPDATE',
    [id],
  );
  requireValue(rec?.owner === owner, 'Это может сделать только владелец', 403);
  requireValue(owner !== u, 'Владелец не может исключить себя');
  const [table, col] = group
    ? ['group_exclusions', 'group_id']
    : ['contest_exclusions', 'contest_id'];
  if (c.restore === true) {
    const res=await tx.query('DELETE FROM ' + table + ' WHERE ' + col + '=$1 AND user_id=$2 RETURNING user_id', [id, u]);
    if(!group && res.rows.length) await logContestAction(tx,id,owner,'restored_member');
    return;
  }
  const reason = string(c.reason, 180, 'До 180 символов', true);
  if (group)
    requireValue(
      await one(tx, 'SELECT 1 FROM memberships WHERE group_id=$1 AND user_id=$2', [id, u]),
      'Участник уже вышел',
      404,
    );
  else
    requireValue(
      (await (await import('./competitions.mjs')).contestRoster(tx, id)).some((x) => x.id === u),
      'Участник не найден в соревновании',
      404,
    );
  await tx.query(
    'INSERT INTO ' + table + '(' + col + ',user_id,reason) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',
    [id, u, reason],
  );
  if (group) {
    await tx.query('DELETE FROM memberships WHERE group_id=$1 AND user_id=$2', [id, u]);
  } else {
    await logContestAction(tx,id,owner,'excluded_member');
    await tx.query('DELETE FROM competition_entries WHERE competition_id=$1 AND user_id=$2', [
      id,
      u,
    ]);
    await tx.query('DELETE FROM contest_access WHERE contest_id=$1 AND user_id=$2', [id, u]);
  }
}
export async function modPeople(db, owner, kind, id) {
  const group = kind === 'group';
  id = recordId(id);
  const rec = await one(
    db,
    group
      ? 'SELECT owner_id AS owner FROM running_groups WHERE id=$1'
      : 'SELECT author_id AS owner FROM group_competitions WHERE id=$1',
    [id],
  );
  requireValue(rec?.owner === owner, 'Нет доступа', 403);
  const blocked = (
    await db.query(
      'SELECT a.id,a.name,x.reason FROM ' +
        (group ? 'group_exclusions' : 'contest_exclusions') +
        ' x JOIN accounts a ON a.id=x.user_id WHERE x.' +
        (group ? 'group_id' : 'contest_id') +
        '=$1 ORDER BY a.name',
      [id],
    )
  ).rows;
  const users = group
    ? (
        await db.query(
          'SELECT a.id,a.name FROM memberships m JOIN accounts a ON a.id=m.user_id WHERE m.group_id=$1 ORDER BY a.name',
          [id],
        )
      ).rows
    : await (await import('./competitions.mjs')).contestRoster(db, id);
  return {
    blocked,
    members: users.filter((x) => x.id !== owner && !blocked.some((b) => b.id === x.id)),
  };
}
export async function logContestAction(tx,id,actor,action) {
  await tx.query('INSERT INTO contest_audit(contest_id,group_id,actor_id,action) SELECT id,group_id,$2,$3 FROM group_competitions WHERE id=$1',[id,actor,action]);
}
export async function contestRotate(tx, owner, id) {
  requireValue(
    (
      await tx.query(
        'UPDATE group_competitions SET invite_code=$3 WHERE id=$1 AND author_id=$2 RETURNING id',
        [recordId(id), owner, token()],
      )
    ).rows.length,
    'Ссылкой управляет владелец',
    403,
  );
  await logContestAction(tx,id,owner,'link_rotated');
}
