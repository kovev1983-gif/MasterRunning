import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID, randomBytes } from 'node:crypto';
import { openDatabase } from './database.mjs';
import { applyChange, snapshot, routeFor, avatarFor, validatedTrack } from './workspace.mjs';
import { makeConnections } from './connections.mjs';
import { summaries, pullWorkouts } from './wearables.mjs';
import { todayInMoscow, addDays } from '../src/domain/analytics.ts';
import { Encoder, Profile } from '@garmin/fitsdk';
import { shortTrack, metres } from '../src/domain/tracks.ts';
import { fitRuns } from '../src/domain/fit.ts';

async function account(db) {
  const id = randomUUID();
  await db.query(
    'INSERT INTO accounts(id,login,login_key,email,email_key,password_hash,name) VALUES($1,$1,$1,$1,$1,$1,$1)',
    [id],
  );
  return id;
}
const change = (db, id, c) => applyChange(db, id, randomUUID(), c);
test('camps use prior revisions over 28 days, keep a balanced roster and score progress against a target', async (t) => {
  const db = await openDatabase();
  t.after(() => db.close());
  const users = [];
  for (let i = 0; i < 5; i++) users.push(await account(db));
  const [owner] = users,
    g = randomUUID(),
    today = todayInMoscow(),
    act = (id, c) => change(db, id, c);
  await act(owner, { type: 'group.create', id: g, name: 'Беговой клуб', description: '' });
  const code = (await snapshot(db, owner)).state.groups[0].inviteCode;
  for (const id of users.slice(1)) await act(id, { type: 'group.join', code });
  const ids = [];
  for (const [i, id] of users.entries()) {
    const run = randomUUID();
    ids.push(run);
    await act(id, {
      type: 'training.save',
      id: run,
      date: addDays(today, -6),
      distanceM: 4000 - i * 700,
      durationSec: 1200,
      note: '',
    });
  }
  const c = {
    type: 'competition.create',
    id: randomUUID(),
    groupId: g,
    title: 'Первые 20 км',
    metric: 'distance',
    aggregation: 'sum',
    target: 20000,
    selectedIds: users.slice(0, 4),
    attributeId: null,
    campCount: 2,
    balanceBy: 'distance',
    start: today,
    end: addDays(today, 4),
  };
  await assert.rejects(() => act(users[1], c), /администратору/);
  await assert.rejects(() => act(owner, { ...c, campCount: 5 }), /участник/);
  await act(owner, c);
  await act(owner, {
    type: 'training.save',
    id: ids[0],
    version: 1,
    date: addDays(today, -6),
    distanceM: 15,
    durationSec: null,
    note: '',
  });
  await act(owner, {
    type: 'training.save',
    id: randomUUID(),
    date: today,
    distanceM: 5000,
    durationSec: 1500,
    note: '',
  });
  const comp = (await snapshot(db, owner)).state.competitions[0];
  assert.equal(comp.target, 20000);
  assert.equal(comp.basis, 'team');
  assert.equal(comp.standings.length, 2);
  const own = comp.standings.find((r) => r.memberIds.includes(owner));
  assert.deepEqual(new Set(own.memberIds), new Set([users[0], users[3]]));
  assert.equal(own.value, 5000);
  assert.equal(own.rank, 1);
  assert.ok(!comp.standings.some((r) => r.memberIds.includes(users[4])));
});
test('owner-only profile fields and GPS routes stay private; historical cross-format duplicates only enrich the route', async (t) => {
  const db = await openDatabase();
  t.after(() => db.close());
  const a = await account(db),
    b = await account(db),
    g = randomUUID();
  await change(db, a, { type: 'group.create', id: g, name: 'Команда', description: '' });
  await change(db, b, {
    type: 'group.join',
    code: (await snapshot(db, a)).state.groups[0].inviteCode,
  });
  const profile = {
    type: 'profile.save',
    name: 'Аня',
    city: 'Томск',
    company: 'Север',
    division: 'Сервис',
    age: 35,
    gender: 'female',
    version: 1,
  };
  await change(db, a, profile);
  await assert.rejects(
    () => change(db, a, { ...profile, version: 2, photo: 'https://example.invalid/private' }),
    /фото/,
  );
  const own = (await snapshot(db, a)).state.users.find((u) => u.id === a),
    peer = (await snapshot(db, b)).state.users.find((u) => u.id === a);
  assert.equal(own.age, 35);
  assert.equal(own.gender, 'female');
  assert.equal(peer.age, null);
  assert.equal(peer.gender, null);
  assert.equal(peer.division, 'Сервис');
  await assert.rejects(() => avatarFor(db, b, a), /недоступно/);
  const run = { vendor: 'coros', start: 1700010000, durationSec: 500, distanceM: 2000 };
  const cmd = (r) => change(db, a, { type: 'training.import', accountId: a, runs: [r] });
  assert.equal((await cmd(run)).inserted, 1);
  const route = [
    [
      [55, 86],
      [55.003, 86.008],
    ],
  ];
  assert.equal((await cmd({ ...run, vendor: 'suunto', route })).duplicates, 1);
  const train = (await snapshot(db, a)).state.trainings[0];
  assert.equal(train.hasRoute, true);
  assert.equal(train.route, undefined);
  assert.deepEqual((await routeFor(db, a, train.id)).route, route);
  await assert.rejects(() => routeFor(db, b, train.id), /недоступен/);
  assert.throws(
    () =>
      validatedTrack([
        [
          [91, 0],
          [0, 0],
        ],
      ]),
    /координаты/,
  );
});
function asJson(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}
test('Polar authorization is browser- and session-bound, encrypts credentials, imports once, runs hourly only on opt-in and disconnects', async (t) => {
  const db = await openDatabase();
  t.after(() => db.close());
  const a = await account(db),
    sid = randomUUID();
  await db.query(
    "INSERT INTO sessions(token_hash,owner_id,expires_at) VALUES($1,$2,now()+interval '1 day')",
    [sid, a],
  );
  const env = {
    VIRGIN42_SYNC_KEY: randomBytes(32).toString('hex'),
    VIRGIN42_POLAR_CLIENT_ID: 'synthetic',
    VIRGIN42_POLAR_CLIENT_SECRET: 'fixture',
  };
  const base = new URL('https://test.invalid/'),
    calls = [];
  const fetcher = async (url, opts) => {
    calls.push(url);
    if (url.includes('oauth2/token')) {
      assert.equal(opts.body.get('redirect_uri'), 'https://test.invalid/api/sync/polar/callback');
      return asJson({ access_token: 'only-a-test-bearer', expires_in: 3600, x_user_id: 85 });
    }
    if (url.endsWith('/users')) return asJson({}, 201);
    if (url.endsWith('/exercises?route=true'))
      return asJson([
        {
          sport: 'RUNNING',
          distance: 5000,
          duration: 'PT27M2S',
          start_time: '2025-01-01T10:00:00',
          start_time_utc_offset: 180,
        },
      ]);
    throw Error('unhandled ' + url);
  };
  const sync = makeConnections(db, base, env, fetcher),
    off = makeConnections(db, base, {}, fetcher);
  assert.equal((await off.status(a)).polar.ready, false);
  await assert.rejects(() => off.start(a, 'polar', sid), /не настроено/);
  const start = await sync.start(a, 'polar', sid),
    u = new URL(start.url);
  u.searchParams.set('code', 'fixture-code');
  await assert.rejects(() => sync.callback('polar', u, 'x'.repeat(43)), /истекла/);
  await sync.callback('polar', u, start.browser);
  await assert.rejects(() => sync.callback('polar', u, start.browser), /истекла/);
  const raw = (await db.query('SELECT credentials FROM sync_links WHERE owner_id=$1', [a])).rows[0]
    .credentials;
  assert.ok(!raw.includes('only-a-test-bearer'));
  assert.equal((await sync.status(a)).polar.automatic, false);
  assert.equal((await sync.pull(a, 'polar')).inserted, 1);
  await assert.rejects(() => sync.pull(a, 'polar'), /30 секунд/);
  await sync.automatic(a, 'polar', true);
  await db.query('UPDATE sync_links SET last_pull=NULL');
  await sync.tick();
  assert.equal((await snapshot(db, a)).state.trainings.length, 1);
  assert.equal(calls.filter((x) => x.endsWith('/exercises?route=true')).length, 2);
  await sync.disconnect(a, 'polar');
  assert.equal((await sync.status(a)).polar.connected, false);
  assert.equal((await db.query('SELECT * FROM sync_links')).rows.length, 0);
});
test('Strava API stays private, Suunto filters sport IDs and Polar uses the UTC offset', async (t) => {
  const db = await openDatabase();
  t.after(() => db.close());
  const a = await account(db),
    sid = randomUUID();
  await db.query(
    "INSERT INTO sessions(token_hash,owner_id,expires_at) VALUES($1,$2,now()+interval '1 day')",
    [sid, a],
  );
  const sample = {
    id:90210,
    sport_type: 'TrailRun',
    start_date: new Date(Date.now()-3600000).toISOString(),
    distance: 5900,
    moving_time: 1700,
  };
  const f = async (url) =>
    url.includes('/oauth/token')
      ? asJson({ access_token: 'fake',refresh_token:'fake-refresh',athlete:{id:21}, expires_in: 3600 })
      : asJson([sample, { ...sample, sport_type: 'Ride' }]);
  const sync = makeConnections(
    db,
    new URL('https://example.invalid/'),
    {
      VIRGIN42_SYNC_KEY: randomBytes(32).toString('hex'),
      VIRGIN42_STRAVA_CLIENT_ID: 'fixture',
      VIRGIN42_STRAVA_CLIENT_SECRET: 'fixture',
    },
    f,
  );
  const st = await sync.start(a, 'strava', sid);
  const u = new URL(st.url);
  u.searchParams.set('code', 'test');
  await sync.callback('strava', u, st.browser);
  const result = await sync.pull(a, 'strava');
  assert.equal(result.privateOnly, true);
  assert.equal(result.runs.length, 1);
  assert.equal((await snapshot(db, a)).state.trainings.length, 0);
  assert.equal(
    summaries('suunto', {
      payload: {
        workouts: [1, 2, 22, 53].map((activityId) => ({
          activityId,
          startTime: 1700000000000,
          totalDistance: 6600.4,
          totalTime: 2200,
        })),
      },
    }).length,
    3,
  );
  assert.equal(
    summaries('polar', [
      {
        sport: 'RUNNING',
        start_time: '2025-01-01T10:00:00',
        start_time_utc_offset: 180,
        duration: 'PT27M2S',
        distance: 5000,
      },
    ])[0].start,
    Date.parse('2025-01-01T07:00:00Z') / 1000,
  );
});
function gpsFit() {
  const start = new Date('2025-09-11T12:00:00Z'),
    end = new Date(+start + 600000),
    enc = new Encoder();
  enc.onMesg(Profile.MesgNum.FILE_ID, {
    type: 'activity',
    manufacturer: 'coros',
    timeCreated: start,
  });
  for (const [i, time] of [start, end].entries())
    enc.onMesg(Profile.MesgNum.RECORD, {
      timestamp: time,
      positionLat: ((55 + i / 100) * 2 ** 31) / 180,
      positionLong: (86 * 2 ** 31) / 180,
    });
  enc.onMesg(Profile.MesgNum.SESSION, {
    sport: 'running',
    startTime: start,
    timestamp: end,
    totalDistance: 1111,
    totalTimerTime: 600,
  });
  return new Uint8Array(enc.close());
}
test('FIT decodes real positions, route sampling preserves segment endpoints and COROS negotiates MCP then reads bounded FIT resources', async () => {
  const bytes = gpsFit();
  assert.equal(fitRuns(bytes.buffer)[0].route[0].length, 2);
  assert.equal(fitRuns(bytes.buffer, false)[0].route, undefined);
  const s = Array.from({ length: 2000 }, (_, i) => [40 + i / 10000, 0]);
  const track = shortTrack([s, s]);
  assert.ok(track.flat().length <= 512);
  assert.deepEqual(track[0].at(-1), s.at(-1));
  assert.ok(Math.abs(metres([0, 0], [0, 1]) - 111195) < 5);
  const seen = [];
  const f = async (url, o) => {
    const m = JSON.parse(o.body);
    seen.push(m.method);
    if (m.method === 'notifications/initialized') return new Response(null, { status: 202 });
    if(m.params?.name==='querySportRecords')return asJson({id:m.id,result:{content:[{type:'text',text:'Sport Records (1 records)\n1. Outdoor Run\nTime Range: startTimestamp='+Date.parse('2025-09-11T12:00:00Z')/1000+'\nDuration: 10:00 | Distance: 1.11 km\nLabelId: 12345678 | SportType: 100'}]}});
    return asJson({
      jsonrpc: '2.0',
      id: m.id,
      result:
        m.id === 1
          ? { protocolVersion: '2025-03-26' }
          : {
              content: [
                { type: 'resource', resource: { blob: Buffer.from(bytes).toString('base64') } },
              ],
            },
    });
  };
  const runs = await pullWorkouts(f, 'coros', {}, { access: 'synthetic' });
  assert.equal(runs[0].distanceM, 1111);
  assert.deepEqual(seen, ['initialize', 'notifications/initialized', 'tools/call','tools/call']);
});
