import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDatabase } from './database.mjs';
import { makeServer } from './http.mjs';
import { todayInMoscow } from '../src/domain/analytics.ts';

test(
  'accounts, persistence, access boundaries and shared results',
  { timeout: 300000 },
  async (t) => {
    const directory = await mkdtemp(join(tmpdir(), 'virgin42-account-test-'));
    let db = await openDatabase({ directory });
    let mail, service, base;
    async function launch() {
      service = makeServer({
        db,
        publicUrl: 'http://127.0.0.1/',
        jwtSecret: 'test-signing-key-virgin42-isolated-account-suite',
        dist: directory,
        deliverMail: async (data) => {
          mail = data;
        },
      });
      await new Promise((ok, fail) => {
        service.once('error', fail);
        service.listen(0, '127.0.0.1', ok);
      });
      base = 'http://127.0.0.1:' + service.address().port + '/api/';
    }
    const stop = async () => {
      if (service?.listening) {
        service.closeAllConnections();
        await new Promise((resolve) => service.close(resolve));
      }
      await db.close();
    };
    t.after(async () => {
      await stop();
      await rm(directory, { recursive: true, force: true });
    });
    await launch();
    async function request(path, body, cookie, expected = 200, origin) {
      const res = await fetch(base + path, {
        method: body === undefined ? 'GET' : 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(cookie ? { cookie } : {}),
          ...(origin ? { origin } : {}),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const json = await res.json();
      assert.equal(res.status, expected, JSON.stringify(json));
      return {
        json,
        cookie: res.headers
          .getSetCookie()
          .map((value) => value.split(';')[0])
          .join('; '),
        headers: res.headers,
      };
    }
    const pass = 'running-test-password';
    const user = async (login) =>
      request(
        'auth/register',
        { login, email: login + '@example.test', name: login, password: pass },
        null,
        201,
      );
    const a = await user('runnerone'),
      b = await user('runnertwo'),
      outsider = await user('runnerthree');
    assert.match(a.headers.get('set-cookie'), /HttpOnly/);
    const action = async (cookie, command, expected = 200, requestId = randomUUID()) =>
      (await request('changes', { requestId, command }, cookie, expected)).json;
    const get = async (cookie) => (await request('session', undefined, cookie)).json;
    const refreshOnly = a.cookie.split('; ').find((part) => part.startsWith('virgin42_session='));
    const accessOnly = a.cookie.split('; ').find((part) => part.startsWith('virgin42_access='));
    assert.equal(accessOnly.split('=').at(-1).split('.').length, 3);
    await request('session', undefined, refreshOnly, 401);
    assert.equal((await request('auth/session')).json, null);
    const renewed = await request('auth/refresh', {}, refreshOnly);
    assert.ok(renewed.cookie && renewed.cookie !== accessOnly);
    assert.equal((await get(renewed.cookie)).viewer.login, 'runnerone');
    assert.equal(
      (await request('auth/session', undefined, refreshOnly)).json.viewer.login,
      'runnerone',
    );
    const empty = await get(a.cookie),
      aid = empty.viewer.id,
      bid = (await get(b.cookie)).viewer.id;
    assert.deepEqual(empty.state.trainings, []);
    assert.equal(empty.state.users.length, 1);
    await request('auth/login', { login: 'runnerone', password: 'wrong' }, null, 401);
    await request(
      'auth/register',
      { login: 'RunnerOne', email: 'different@example.test', password: pass },
      null,
      409,
    );
    await request('changes', {}, a.cookie, 403, 'https://unrelated.invalid');
    const gid = randomUUID(),
      tid = randomUUID(),
      requestId = randomUUID(),
      date = todayInMoscow();
    const group = await action(a.cookie, {
      type: 'group.create',
      id: gid,
      name: 'Test group',
      description: '',
    });
    const code = group.state.groups[0].inviteCode;
    assert.deepEqual(Object.keys((await request('invites/' + code)).json).sort(), [
      'id',
      'members',
      'name',
    ]);
    const training = {
      type: 'training.save',
      id: tid,
      date,
      distanceM: 5250,
      mapAudience: 'private',
      durationSec: null,
      note: 'личная заметка',
    };
    const results = await Promise.all([
      action(a.cookie, training, 200, requestId),
      action(a.cookie, training, 200, requestId),
    ]);
    for (const s of results) assert.equal(s.state.trainings.length, 1);
    await action(a.cookie, { ...training, distanceM: 7000 }, 409, requestId);
    await action(a.cookie, {
      type: 'goal.save',
      id: randomUUID(),
      metric: 'distance',
      period: 'week',
      target: 10000,
    });
    await action(b.cookie, { type: 'group.join', code });
    await action(b.cookie, { type: 'group.join', code });
    await action(b.cookie, {
      type: 'training.save',
      id: randomUUID(),
      date,
      distanceM: 3000,
      durationSec: 900,
      note: '',
    });
    const other = await get(b.cookie);
    assert.equal(other.stats.week[aid].distance, 5250);
    assert.equal(other.stats.week[aid].timedDistance, 0);
    assert.deepEqual(other.stats.week[aid].dailyMetres, {});
    assert.deepEqual((await get(a.cookie)).stats.week[aid].dailyMetres, { [date]: 5250 });
    assert.deepEqual(other.stats.month[bid].dailyMetres, { [date]: 3000 });
    assert.equal(other.stats.week[bid].duration, 900);
    assert.equal(other.state.groups[0].memberIds.length, 2);
    assert.equal(other.state.goals.length, 0);
    assert.ok(!JSON.stringify(other).includes('личная заметка'));
    assert.ok(!JSON.stringify(other).includes('runnerone@example.test'));
    const notMember = await get(outsider.cookie);
    assert.equal(notMember.state.groups.length, 0);
    assert.equal(notMember.stats.week[aid], undefined);
    await action(b.cookie, { ...training, version: 1 }, 409);
    await action(b.cookie, { type: 'training.delete', id: tid, version: 1 }, 409);
    await action(a.cookie, { ...training, distanceM: 6000, version: 1 });
    await action(a.cookie, { ...training, distanceM: 6500, version: 1 }, 409);
    await action(b.cookie, { type: 'group.rotate', id: gid }, 403);
    const gift = {
      type: 'message.send',
      id: randomUUID(),
      groupId: gid,
      topic: 'competition',
      body: 'Поздравляю',
      gift: { recipientId: bid, sticker: '🏆' },
    };
    await action(a.cookie, gift);
    assert.equal((await get(b.cookie)).state.messages[0].gift.recipientId, bid);
    await action(outsider.cookie, { ...gift, id: randomUUID() }, 403);
    await action(a.cookie, { type: 'theme.set', theme: 'dark' });
    await action(a.cookie, { type: 'profile.save', name: 'Новое имя', city: 'Москва', version: 1 });
    await action(a.cookie, { type: 'group.rotate', id: gid });
    await request('invites/' + code, undefined, null, 404);
    await stop();
    db = await openDatabase({ directory });
    await launch();
    const again = await request('auth/login', { login: 'RUNNERONE@example.test', password: pass });
    const after = await get(again.cookie);
    assert.equal(after.state.trainings[0].distanceM, 6000);
    assert.equal(after.state.goals.length, 1);
    assert.equal(after.state.theme, 'dark');
    assert.equal(after.state.users.find((u) => u.id === aid).name, 'Новое имя');
    const deleted = await action(again.cookie, { type: 'training.delete', id: tid, version: 2 });
    assert.equal(deleted.state.trainings.length, 0);
    assert.equal(deleted.state.earnedRunIds.length, 1);
    assert.equal((await get(b.cookie)).stats.week[aid].runs, 0);
    await request('auth/recover', { email: 'runnerone@example.test' });
    assert.equal(mail.to, 'runnerone@example.test');
    const reset = mail.text.match(/#reset=([\w-]+)/)[1];
    await request('auth/reset', { token: reset, password: pass + 'next' });
    await request('auth/reset', { token: reset, password: pass + 'extra' }, null, 400);
    await request('session', undefined, a.cookie, 401);
    await request('session', undefined, again.cookie, 401);
    const last = await request('auth/login', { login: 'runnerone', password: pass + 'next' });
    await request('auth/logout', {}, last.cookie);
    await request('session', undefined, last.cookie, 401);
  },
);
