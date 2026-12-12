import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { openDatabase } from './database.mjs';
import { applyChange, snapshot } from './workspace.mjs';
import { todayInMoscow, addDays } from '../src/domain/analytics.ts';

async function runner(db, name) {
  const id = randomUUID();
  await db.query(
    'INSERT INTO accounts(id,login,login_key,email,email_key,password_hash,name) VALUES($1,$2,$2,$3,$3,$4,$2)',
    [id, name, name + '@test.invalid', 'unused'],
  );
  return id;
}

test('version 1 migration preserves existing members, administrator and recorded scores', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'virgin42-migration-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const original = new PGlite(directory);
  await original.exec(await readFile(new URL('./schema.sql', import.meta.url), 'utf8'));
  await original.exec(
    'CREATE TABLE virgin42_migrations(version integer PRIMARY KEY);INSERT INTO virgin42_migrations VALUES(1)',
  );
  const owner = await runner(original, 'legacy'),
    group = randomUUID(),
    run = randomUUID();
  await original.query(
    'INSERT INTO running_groups(id,name,owner_id,invite_code) VALUES($1,$2,$3,$4)',
    [group, 'Group', owner, randomUUID()],
  );
  await original.query('INSERT INTO memberships(group_id,user_id) VALUES($1,$2)', [group, owner]);
  await original.query(
    'INSERT INTO trainings(id,owner_id,day,distance_m) VALUES($1,$2,current_date,6400)',
    [run, owner],
  );
  await original.close();
  const db = await openDatabase({ directory });
  try {
    const s = await snapshot(db, owner);
    assert.deepEqual(s.state.groups[0].adminIds, [owner]);
    assert.equal(s.state.trainings[0].distanceM, 6400);
    assert.equal(
      (
        await db.query('SELECT distance_m FROM training_score_revisions WHERE training_id=$1', [
          run,
        ])
      ).rows[0].distance_m,
      6400,
    );
  } finally {
    await db.close();
  }
});

test('group contests use authorized membership, start roster, weighted pace and immutable finish', async (t) => {
  const db = await openDatabase();
  t.after(() => db.close());
  const a = await runner(db, 'owner'),
    b = await runner(db, 'member'),
    outsider = await runner(db, 'visitor'),
    late = await runner(db, 'late');
  const groupId = randomUUID(),
    attrId = randomUUID(),
    east = randomUUID(),
    west = randomUUID(),
    today = todayInMoscow();
  const act = (who, command, id = randomUUID()) => applyChange(db, who, id, command);
  const get = async (who) => (await snapshot(db, who)).state;
  await act(a, { type: 'group.create', id: groupId, name: 'Club', description: '' });
  const code = (await get(a)).groups[0].inviteCode;
  await act(b, { type: 'group.join', code });
  const attribute = {
    type: 'attribute.save',
    groupId,
    id: attrId,
    name: 'Команда',
    archived: false,
    options: [
      { id: east, label: 'Восток', archived: false },
      { id: west, label: 'Запад', archived: false },
    ],
  };
  await assert.rejects(act(b, attribute), (e) => e.status === 403);
  await assert.rejects(
    act(outsider, { type: 'group.admin', groupId, userId: b, enabled: true }),
    (e) => e.status === 403,
  );
  await act(a, { type: 'group.admin', groupId, userId: b, enabled: true });
  await assert.rejects(
    act(b, { type: 'group.admin', groupId, userId: a, enabled: false }),
    (e) => e.status === 403,
  );
  await act(b, attribute);
  const choose = (who, valueId) => act(who, { type: 'attribute.choose', id: attrId, valueId });
  await assert.rejects(choose(outsider, east), (e) => e.status === 403);
  await choose(a, east);
  await choose(b, east);
  const contest = {
    type: 'competition.create',
    id: randomUUID(),
    groupId,
    title: 'Зачёт',
    start: today,
    end: today,
    metric: 'distance',
    aggregation: 'avg_participant',
    attributeId: attrId,
    selectedIds: null,
  };
  await assert.rejects(act(outsider, contest), (e) => e.status === 403);
  await assert.rejects(act(b, { ...contest, selectedIds: [outsider] }), (e) => e.status === 400);
  const requestId = randomUUID();
  await act(b, contest, requestId);
  await act(b, contest, requestId);
  const run = {
    type: 'training.save',
    id: randomUUID(),
    date: today,
    distanceM: 6000,
    durationSec: 1800,
    note: 'private',
  };
  await act(a, run);
  const untimed = { ...run, id: randomUUID(), distanceM: 4000, durationSec: null };
  await act(a, untimed);
  const pace = {
    ...contest,
    id: randomUUID(),
    title: 'Темп',
    metric: 'pace',
    aggregation: 'sum',
    selectedIds: [a, b],
  };
  await act(b, pace);
  const personal = {
    ...contest,
    id: randomUUID(),
    title: 'Количество',
    metric: 'runs',
    aggregation: 'sum',
    attributeId: null,
  };
  await act(a, personal);
  await choose(b, west);
  await act(b, {
    ...attribute,
    version: 1,
    options: [{ ...attribute.options[0], label: 'Новый восток' }, attribute.options[1]],
  });
  await act(late, { type: 'group.join', code });
  await choose(late, east);
  await act(late, { ...run, id: randomUUID(), distanceM: 12000 });
  const observed = await get(b);
  const one = observed.competitions.find((c) => c.id === contest.id);
  assert.deepEqual(
    one.standings.map((r) => [r.name, r.value, r.rank]),
    [['Восток', 5000, 1]],
  );
  assert.deepEqual([...one.standings[0].memberIds].sort(), [a, b].sort());
  assert.equal(observed.groups[0].attributes[0].choices[b], west);
  assert.equal(observed.competitions.find((c) => c.id === pace.id).standings[0].value, 300);
  assert.deepEqual(
    observed.competitions.find((c) => c.id === personal.id).standings.map((r) => r.value),
    [2, 0],
  );
  assert.equal(observed.messages.filter((m) => m.body.includes('«Зачёт»')).length, 1);
  const external=await get(outsider);assert.equal(external.competitions.length,3);assert.equal(external.groups.length,0);assert.deepEqual(external.messages,[]);
  const tomorrow = addDays(today, 1);
  const future = { ...personal, id: randomUUID(), start: tomorrow, end: tomorrow };
  await act(a, future);
  assert.deepEqual((await get(a)).competitions.find((c) => c.id === future.id).standings, []);
  // Move the fixture's dates to yesterday, with one revision on either side of midnight.
  const yesterday = addDays(today, -1);
  await db.query('UPDATE group_competitions SET start_day=$2::date,end_day=$2::date WHERE id=$1', [
    contest.id,
    yesterday,
  ]);
  await db.query(
    "UPDATE training_score_revisions SET day=$2::date, changed_at=$2::date::timestamp AT TIME ZONE 'Europe/Moscow' WHERE training_id=$1",
    [run.id, yesterday],
  );
  await act(a, { ...run, distanceM: 8000, version: 1 });
  const final = (await get(a)).competitions.find((c) => c.id === contest.id);
  assert.equal(final.standings[0].value, 3000);
  await act(a, { type: 'training.delete', id: run.id, version: 2 });
  assert.deepEqual(
    (await get(b)).competitions.find((c) => c.id === contest.id).standings,
    final.standings,
  );
  await act(a, { type: 'group.admin', groupId, userId: b, enabled: false });
  await assert.rejects(act(b, { ...personal, id: randomUUID() }), (e) => e.status === 403);
});
