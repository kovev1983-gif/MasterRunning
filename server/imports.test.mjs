import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { openDatabase } from './database.mjs';
import { applyChange, snapshot } from './workspace.mjs';

test('watch imports update the journal and rating once per account and survive edits, retries and deletes', async (t) => {
  const db = await openDatabase();
  t.after(() => db.close());
  const owner = randomUUID(),
    peer = randomUUID(),
    group = randomUUID();
  for (const id of [owner, peer]) {
    await db.query(
      'INSERT INTO accounts(id,login,login_key,email,email_key,password_hash,name) VALUES($1,$1,$1,$1,$1,$1,$1)',
      [id],
    );
  }
  await applyChange(db, owner, randomUUID(), {
    type: 'group.create',
    id: group,
    name: 'Клуб',
    description: '',
  });
  const code = (await snapshot(db, owner)).state.groups[0].inviteCode;
  await applyChange(db, peer, randomUUID(), { type: 'group.join', code });
  const run = {
    vendor: 'coros',
    start: Math.floor(new Date('2025-09-11T21:15:00Z').getTime() / 1000),
    distanceM: 6432,
    durationSec: 2108,
  };
  const command = { type: 'training.import', accountId: owner, runs: [run] };
  const requestId = randomUUID(),
    act = (body, id = randomUUID()) => applyChange(db, owner, id, body);
  const [one, two] = await Promise.all([act(command, requestId), act(command)]);
  assert.equal(one.inserted + two.inserted, 1);
  assert.deepEqual(await act(command, requestId), one);
  assert.deepEqual(await act(command), { inserted: 0, duplicates: 1 });
  const day = '2025-09-12',
    s = await snapshot(db, owner, day);
  const imported = s.state.trainings[0];
  assert.equal(imported.date, day);
  assert.equal(imported.source, 'import');
  assert.equal(imported.importVendor, 'coros');
  assert.equal(s.stats.week[owner].distance, 6432);
  assert.equal((await snapshot(db, peer, day)).state.trainings.length, 0);
  await assert.rejects(() => applyChange(db, peer, randomUUID(), command), /Аккаунт изменился/);
  assert.equal(
    (await applyChange(db, peer, randomUUID(), { ...command, accountId: peer })).inserted,
    1,
  );
  await act({
    type: 'training.save',
    id: imported.id,
    version: 1,
    date: day,
    distanceM: 6500,
    durationSec: 2110,
    note: 'Правка',
  });
  assert.equal((await act(command)).duplicates, 1);
  assert.equal((await snapshot(db, owner, day)).stats.week[owner].distance, 6500);
  await act({ type: 'training.delete', id: imported.id, version: 2 });
  assert.equal((await act(command)).duplicates, 1);
  const final = await snapshot(db, owner, day);
  assert.equal(final.state.trainings.length, 0);
  assert.equal(final.state.earnedRunIds.length, 1);
  assert.equal(final.stats.week[owner].runs, 0);
  await assert.rejects(() =>
    act({
      ...command,
      runs: [
        { ...run, start: run.start + 5 },
        { ...run, distanceM: 0 },
      ],
    }),
  );
  assert.equal((await snapshot(db, owner, day)).state.earnedRunIds.length, 1);
});
