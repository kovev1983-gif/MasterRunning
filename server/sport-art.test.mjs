import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID as id, createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { openDatabase } from './database.mjs';
import { snapshot, applyChange } from './workspace.mjs';
import { contestPhoto, validEmoji } from './sport-art.mjs';
import { todayInMoscow, addDays } from '../src/domain/analytics.ts';
const art = JSON.parse(await readFile(new URL('../src/domain/sport-art.json', import.meta.url)));
async function setup(t) {
  const db = await openDatabase();
  t.after(() => db.close());
  const person = async () => {
    const a = id();
    await db.query(
      'INSERT INTO accounts(id,login,login_key,email,email_key,password_hash,name) VALUES($1,$1,$1,$1,$1,$1,$1)',
      [a],
    );
    return a;
  };
  const a = await person(),
    b = await person(),
    c = await person(),
    g = id(),
    act = (u, cmd, r = id()) => applyChange(db, u, r, cmd),
    snap = async (u) => (await snapshot(db, u)).state;
  await act(a, { type: 'group.create', id: g, name: 'Беговой клуб', description: '' });
  await act(b, { type: 'group.join.open', id: g });
  return { db, g, a, b, c, act, snap };
}
test('20 illustrated packs contain 194 individually distinct small transparent WebP images', async () => {
  assert.equal(art.packs.length, 20);
  const ids = new Set(),
    hashes = new Set(),
    labels = new Set();
  let bytes = 0;
  for (const p of art.packs) {
    assert.equal(p.items.length, p.id==='winter'?4:10);
    assert.equal(p.emojis.length, 5);
    for (const s of p.items) {
      ids.add(s.id);
      labels.add(s.label);
      const b = await readFile(new URL('../public/stickers/v1/' + s.id + '.webp', import.meta.url));
      assert.equal(b.toString('ascii', 0, 4), 'RIFF');
      assert.equal(b.toString('ascii', 8, 12), 'WEBP');
      assert.ok(b.includes(Buffer.from('ALPH', 'ascii')));
      assert.ok(b.length > 4000);
      bytes += b.length;
      hashes.add(createHash('sha256').update(b).digest('hex'));
    }
  }
  assert.equal(ids.size, 194);
  assert.equal(hashes.size, 194);
  assert.equal(labels.size, 194);
  assert.ok(bytes < 8000000);
  assert.ok(art.emojis.every(validEmoji));
  assert.ok(validEmoji('👩🏽‍🦽'));
  assert.ok(validEmoji('🇷🇺'));
  for (const s of ['abc', '🙂🙂', 'https://site', 'a', '3']) assert.equal(validEmoji(s), false);
});
test('chat sticker and emoji captions survive, scoped to member and topic, with no gift or XP', async (t) => {
  const { db, g, a, b, c, act, snap } = await setup(t);
  const topic = id();
  await act(a, {
    type: 'topic.save',
    groupId: g,
    id: topic,
    name: 'Трейл',
    description: '',
    pinned: false,
    archived: false,
  });
  const before = (await snap(a)).users.find((x) => x.id === a).level.xp;
  const msg = { type: 'message.send', id: id(), groupId: g, topic, body: '', stickerId: 'wild-04' },
    op = id();
  await act(a, msg, op);
  await act(a, msg, op);
  assert.deepEqual(
    (await snap(b)).messages
      .filter((x) => x.id === msg.id)
      .map((x) => [x.topic, x.body, x.stickerId, x.gift]),
    [[topic, '', 'wild-04', undefined]],
  );
  assert.equal(
    (await snap(c)).messages.some((x) => x.id === msg.id),
    false,
  );
  const body = 'Бежим 🏃‍♀️ вместе 💚';
  await act(b, { ...msg, id: id(), body, stickerId: 'start-01' });
  assert.ok((await snap(a)).messages.some((x) => x.body === body && x.stickerId === 'start-01'));
  await act(b, { ...msg, id: id(), stickerId: undefined, body: '🎉' });
  await assert.rejects(act(c, { ...msg, id: id() }));
  await assert.rejects(act(b, { ...msg, id: id(), stickerId: 'https://example.invalid/p.png' }));
  await assert.rejects(act(b, { ...msg, id: id(), stickerId: 'wild-11' }));
  await assert.rejects(act(b, { ...msg, id: id(), stickerId: null }));
  await act(a, {
    type: 'topic.save',
    groupId: g,
    id: topic,
    name: 'Трейл',
    description: '',
    pinned: false,
    archived: true,
  });
  await assert.rejects(act(b, { ...msg, id: id() }));
  assert.equal((await snap(a)).users.find((x) => x.id === a).level.xp, before);
  assert.equal(
    (await db.query('SELECT COUNT(*)::int AS n FROM messages WHERE recipient_id IS NOT NULL'))
      .rows[0].n,
    0,
  );
});
test('one organizer controls visible contest badge, JPEG stored separately and replaceable', async (t) => {
  const { db, g, a, b, c, act, snap } = await setup(t),
    cid = id(),
    day = todayInMoscow();
  const cmd = {
    type: 'competition.create',
    id: cid,
    groupId: g,
    title: 'Быстрый старт',
    metric: 'distance',
    aggregation: 'sum',
    start: day,
    end: addDays(day, 1),
    badge: { kind: 'sticker', value: 'finish-01' },
  };
  await act(a, cmd);
  const current = async () => (await snap(c)).competitions.find((x) => x.id === cid).badge;
  assert.deepEqual(await current(), cmd.badge);
  const set = (actor, badge) => act(actor, { type: 'competition.badge', id: cid, badge });
  await assert.rejects(set(b, { kind: 'emoji', value: '🔥' }), (e) => e.status === 403);
  for (const v of [
    { kind: 'emoji', value: '🏃🏽‍♀️' },
    { kind: 'icon', value: 'mountain' },
    { kind: 'sticker', value: 'team-02' },
  ]) {
    await set(a, v);
    assert.deepEqual(await current(), v);
  }
  const jpg = await readFile(new URL('./fixtures/sport-badge.jpg', import.meta.url));
  await set(a, { kind: 'photo', value: 'data:image/jpeg;base64,' + jpg.toString('base64') });
  assert.equal((await current()).kind, 'photo');
  assert.match((await current()).value, /^[a-f0-9]{16}$/);
  const stored = await contestPhoto(db, cid);
  assert.equal(stored.readUInt16BE(0), 0xffd8);
  assert.equal(stored.readUInt16BE(stored.length - 2), 0xffd9);
  await assert.rejects(set(a, { kind: 'photo', value: 'https://example.invalid/any' }));
  await assert.rejects(set(a, { kind: 'emoji', value: 'несколько' }));
  await assert.rejects(set(a, { kind: 'icon', value: 'javascript:foo' }));
  await set(a, null);
  assert.equal(await current(), undefined);
  await assert.rejects(contestPhoto(db, cid), (e) => e.status === 404);
});
test('appearance is private, survives a new snapshot, and rejects invalid colours, motif and opacity', async (t) => {
  const { a, b, act, snap } = await setup(t);
  const prefs = {
    type: 'appearance.save',
    accent: '#7944bf',
    ink: '#166f55',
    motif: 'trails',
    tint: '#e4bf90',
    opacity: 25,
    enabled: true,
  };
  await act(a, prefs);
  const v = await snap(a),
    other = await snap(b);
  assert.deepEqual(
    [v.appAccent, v.chatMotif, v.chatColor, v.chatTint, v.chatOpacity, v.chatPattern],
    ['#7944bf', 'trails', '#166f55', '#e4bf90', 25, true],
  );
  assert.equal(other.appAccent, 'brand');
  await act(a, { ...prefs, accent: 'premium:blackgold', motif: 'theme', tint: 'auto' });
  const themed = await snap(a);
  assert.equal(themed.appAccent, 'premium:blackgold');
  assert.equal(themed.chatMotif, 'theme');
  assert.equal((await snap(b)).appAccent, 'brand');
  for (const bad of [
    { accent: 'url(evil)' },
    { accent: 'premium:unknown' },
    { motif: 'bad' },
    { opacity: 50 },
    { tint: 'pink' },
    { ink: 'html' },
  ])
    await assert.rejects(act(a, { ...prefs, ...bad }));
  await act(a, { ...prefs, accent: 'brand', motif: 'plain', enabled: false, tint: 'auto' });
  assert.equal((await snap(a)).chatPattern, false);
  await act(a, { type: 'pattern.style', color: 'amber', opacity: 14 });
  assert.equal((await snap(a)).chatColor, 'amber');
});

test('profile camps use start-time values; missing profiles may enroll later and two companies remain separate', async (t) => {
  const { a, b, c, db, g, act, snap } = await setup(t),
    day = todayInMoscow();
  await db.query(
    "UPDATE accounts SET region='Москва',company='А',division='ИТ',gender='female' WHERE id=$1",
    [a],
  );
  await db.query(
    "UPDATE accounts SET region='Тюмень',company='Б',division='ИТ',gender='male' WHERE id=$1",
    [b],
  );
  const base = {
    type: 'competition.create',
    groupId: g,
    title: 'Кубок',
    metric: 'runs',
    aggregation: 'avg_participant',
    start: day,
    end: addDays(day, 2),
  };
  for (const [key, labels] of [
    ['division', ['А · ИТ', 'Б · ИТ']],
    ['gender', ['Женщины', 'Мужчины']],
    ['company', ['А', 'Б']],
    ['region', ['Москва', 'Тюмень']],
  ]) {
    const cid = id();
    await act(a, { ...base, id: cid, profileField: key });
    const contest = (await snap(c)).competitions.find((x) => x.id === cid);
    assert.equal(contest.basis, 'team');
    assert.equal(contest.profileField, key);
    assert.deepEqual(contest.standings.map((r) => r.name).sort(), labels.sort());
    if (key === 'region') {
      await db.query("UPDATE accounts SET region='Омск' WHERE id=$1", [b]);
      assert.ok(
        (await snap(a)).competitions
          .find((x) => x.id === cid)
          .standings.some((x) => x.name === 'Тюмень'),
      );
      await assert.rejects(act(c, { type: 'competition.join', id: cid }));
      await db.query("UPDATE accounts SET region='Москва' WHERE id=$1", [c]);
      await act(c, { type: 'competition.join', id: cid, bucketId: 'other' });
      const row = (await snap(c)).competitions
        .find((x) => x.id === cid)
        .standings.find((x) => x.name === 'Москва');
      assert.ok(row.memberIds.includes(a) && row.memberIds.includes(c));
    }
  }
  await assert.rejects(act(a, { ...base, id: id(), profileField: 'age' }));
  await assert.rejects(act(a, { ...base, id: id(), profileField: 'company', scope: 'inter' }));
});
test('event routes require membership and per-event opt-in; routes paginate, revoke and stay isolated', async (t) => {
  const { eventTracks } = await import('./event-tracks.mjs');
  const { a, b, c, db, act, snap } = await setup(t),
    g = id(),
    h = id(),
    date = addDays(todayInMoscow(), 1),
    create = (id) => ({
      type: 'event.create',
      id,
      title: 'Вместе',
      date,
      time: '09:30',
      geo: { lat: 55.75, lon: 37.62 },
      distanceM: 10000,
      location: 'Старт',
    });
  await act(a, create(g));
  await act(a, create(h));
  await act(b, { type: 'event.join', id: g, join: true });
  const coords = JSON.stringify([
    [
      [55.75, 37.62],
      [55.751, 37.625],
    ],
  ]);
  for (let i = 0; i < 22; i++)
    await db.query(
      'INSERT INTO trainings(id,owner_id,day,event_id,distance_m,route) VALUES($1,$2,$3,$4,1200,$5::jsonb)',
      [id(), a, date, g, coords],
    );
  await db.query(
    'INSERT INTO trainings(id,owner_id,day,event_id,distance_m,route) VALUES($1,$2,$3,$4,1200,$5::jsonb)',
    [id(), a, date, h, coords],
  );
  await db.query(
    "INSERT INTO trainings(id,owner_id,day,event_id,distance_m,route,import_vendor,import_start,import_distance_m) VALUES($1,$2,$3,$4,2200,$5::jsonb,'strava',12345,2200)",
    [id(), a, date, g, coords],
  );
  await assert.rejects(eventTracks(db, c, g), (e) => e.status === 403);
  await assert.rejects(
    act(c, { type: 'event.tracks', id: g, enabled: true }),
    (e) => e.status === 403,
  );
  assert.equal((await eventTracks(db, b, g)).items.length, 0);
  await act(a, { type: 'event.tracks', id: g, enabled: true });
  assert.equal((await snap(a)).events.find((e) => e.id === g).shareTracks, true);
  assert.equal((await snap(b)).events.find((e) => e.id === g).shareTracks, false);
  const first = await eventTracks(db, b, g);
  assert.equal(first.items.length, 20);
  const second = await eventTracks(db, b, g, first.next);
  assert.equal(second.items.length, 2);
  assert.equal(second.next, null);
  assert.equal(new Set([...first.items, ...second.items].map((x) => x.id)).size, 22);
  assert.deepEqual(first.items[0].route, JSON.parse(coords));
  await act(a, { type: 'event.tracks', id: g, enabled: false });
  assert.deepEqual((await eventTracks(db, b, g)).items, []);
});

test('artwork gifts preserve the selected topic, profile recipient, daily limit and readable notification', async (t) => {
  const { a, b, g, db, act, snap } = await setup(t);
  const cmd = {
    type: 'message.send',
    id: id(),
    groupId: g,
    topic: 'general',
    body: 'С финишем!',
    gift: { recipientId: b, sticker: 'art:finish-02' },
  };
  await act(a, cmd);
  const received = await snap(b);
  assert.deepEqual(received.messages.find((x) => x.id === cmd.id).gift, {
    recipientId: b,
    sticker: 'art:finish-02',
  });
  assert.equal(received.messages.find((x) => x.id === cmd.id).topic, 'general');
  assert.ok(received.notices.some((x) => x.body.includes('Медаль')));
  await assert.rejects(
    act(a, { ...cmd, id: id(), gift: { recipientId: a, sticker: 'art:pace-01' } }),
  );
  await assert.rejects(
    act(a, { ...cmd, id: id(), gift: { recipientId: b, sticker: 'art:fake-01' } }),
  );
  await db.query(
    'UPDATE reward_rules SET gift_limit=1 WHERE id=(SELECT max(id) FROM reward_rules)',
  );
  await assert.rejects(act(a, { ...cmd, id: id() }), (e) => e.status === 429);
});

test('private clubs and contests hide from outsiders, rotate separately, owner exclusions require explicit reinstatement', async (t) => {
  const { a, b, c, db, act, snap } = await setup(t),
    g = id(),
    cid = id(),
    day = todayInMoscow();
  const { contestPreview, modPeople } = await import('./club-access.mjs');
  await act(a, {
    type: 'group.create',
    id: g,
    name: 'Только по ссылке',
    description: '',
    private: true,
  });
  const group = (await snap(a)).groups.find((x) => x.id === g);
  assert.ok(group.private);
  assert.ok(!(await snap(c)).catalog.some((x) => x.id === g));
  await assert.rejects(act(b, { type: 'group.join.open', id: g }));
  await act(b, { type: 'group.join', code: group.inviteCode });
  await act(a, {
    type: 'competition.create',
    id: cid,
    groupId: g,
    title: 'Частный спринт',
    start: day,
    end: addDays(day, 2),
    metric: 'runs',
    aggregation: 'sum',
  });
  const contest = (await snap(a)).competitions.find((x) => x.id === cid);
  assert.ok(contest.private);
  for (const other of [b, c]) {
    assert.ok(!(await snap(other)).competitions.some((x) => x.id === cid));
    await assert.rejects(act(other, { type: 'competition.join', id: cid }));
    assert.ok(!(await snap(other)).messages.some((x) => x.body.includes('Частный спринт')));
  }
  assert.notEqual(group.inviteCode, contest.inviteCode);
  assert.equal((await contestPreview(db, contest.inviteCode)).id, cid);
  await act(c, { type: 'competition.invite', code: contest.inviteCode });
  assert.ok((await snap(c)).competitions.find((x) => x.id === cid)?.enrolled);
  assert.equal(
    (await snap(c)).groups.some((x) => x.id === g),
    false,
  );
  await assert.rejects(
    act(b, { type: 'competition.moderate', id: cid, userId: c, reason: 'правила' }),
  );
  await act(a, { type: 'competition.moderate', id: cid, userId: c, reason: 'правила' });
  assert.equal((await modPeople(db, a, 'contest', cid)).blocked[0].id, c);
  assert.ok(!(await snap(c)).competitions.some((x) => x.id === cid));
  assert.ok(
    !(await snap(a)).competitions
      .find((x) => x.id === cid)
      .standings.some((x) => x.memberIds.includes(c)),
  );
  await assert.rejects(act(c, { type: 'competition.invite', code: contest.inviteCode }));
  await act(a, { type: 'competition.moderate', id: cid, userId: c, restore: true });
  await act(a, { type: 'competition.rotate', id: cid });
  await assert.rejects(contestPreview(db, contest.inviteCode));
  await act(c, {
    type: 'competition.invite',
    code: (await snap(a)).competitions.find((x) => x.id === cid).inviteCode,
  });
  await assert.rejects(act(b, { type: 'group.moderate', id: g, userId: a, reason: '' }));
  await act(a, { type: 'group.moderate', id: g, userId: b, reason: 'Нарушение' });
  await assert.rejects(act(b, { type: 'group.join', code: group.inviteCode }));
  await assert.rejects(
    act(b, { type: 'message.send', id: id(), groupId: g, topic: 'general', body: '!' }),
  );
  await act(a, { type: 'group.moderate', id: g, userId: b, restore: true });
  await act(b, { type: 'group.join', code: group.inviteCode });
  assert.ok((await snap(b)).groups.some((x) => x.id === g));
});
test('two-person run invitation is private, recipient controls acceptance, third-party link cannot enroll', async (t) => {
  const { a, b, c, db, act, snap } = await setup(t),
    eid = id(),
    date = addDays(todayInMoscow(), 1);
  await act(a, {
    type: 'event.create',
    id: eid,
    title: 'Вместе на рассвете',
    invitee: b,
    date,
    time: '08:30',
    geo: { lat: 55.75, lon: 37.62 },
    location: 'Парк',
    distanceM: 3200,
  });
  const event = (await snap(b)).events.find((e) => e.id === eid);
  assert.equal(event.reply, 'pending');
  assert.ok(!event.participantIds.includes(b));
  assert.ok(!(await snap(c)).events.some((e) => e.id === eid));
  await assert.rejects(act(c, { type: 'event.join', id: eid, join: true }));
  await assert.rejects(act(c, { type: 'event.reply', id: eid, accept: true }));
  const { registrationInvite } = await import('./invitations.mjs');
  await db.transaction((tx) => registrationInvite(tx, c, { kind: 'event', code: event.code }));
  assert.equal(
    (await db.query('SELECT 1 FROM event_members WHERE event_id=$1 AND user_id=$2', [eid, c])).rows
      .length,
    0,
  );
  await act(b, { type: 'event.reply', id: eid, accept: false });
  assert.equal((await snap(a)).events.find((e) => e.id === eid).reply, 'declined');
  await act(b, { type: 'event.reply', id: eid, accept: true });
  assert.equal((await snap(a)).events.find((e) => e.id === eid).participantIds.length, 2);
  assert.ok((await snap(a)).notices.some((n) => n.kind === 'event.answer'));
});
