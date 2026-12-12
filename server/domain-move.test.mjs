import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { request } from 'node:http';
import { openDatabase } from './database.mjs';
import { makeServer } from './http.mjs';
import { makeConnections } from './connections.mjs';
import { domainMove, primary, legacy } from './domain-move.mjs';
import { token, digest } from './validation.mjs';

async function setup(t) {
  const db = await openDatabase();
  t.after(() => db.close());
  const owner = randomUUID(),
    secret = token();
  await db.query(
    'INSERT INTO accounts(id,login,login_key,email,email_key,password_hash,name) VALUES($1,$1,$1,$1,$1,$1,$1)',
    [owner],
  );
  await db.query(
    "INSERT INTO sessions(token_hash,owner_id,expires_at) VALUES($1,$2,now()+interval '45 minutes')",
    [digest(secret), owner],
  );
  return { db, owner, secret };
}

test('a handoff is short-lived, proof-bound, single use and subject to session revocation', async (t) => {
  const { db, secret } = await setup(t);
  let time = 0;
  const move = domainMove(db, () => time);
  const begin = async () => {
    const { hop, cookie } = await move.start(null);
    const proof = cookie.split(';')[0].split('=')[1];
    const { ticket } = await move.check(hop, secret);
    assert.equal(await move.check(hop, secret), null);
    return { ticket, proof };
  };
  assert.equal(await move.start(secret), null);
  const wrong = await begin();
  assert.equal(await move.finish(wrong.ticket, token()), null);
  assert.equal(await move.finish(wrong.ticket, wrong.proof), null);
  const old = await begin();
  time += 91000;
  assert.equal(await move.finish(old.ticket, old.proof), null);
  const existing = await begin();
  assert.equal(await move.finish(existing.ticket, existing.proof, secret), null);
  const revoked = await begin();
  await db.query('DELETE FROM sessions WHERE token_hash=$1', [digest(secret)]);
  assert.equal(await move.finish(revoked.ticket, revoked.proof), null);
});

test('only the two expected hosts participate and logout revokes both with no copied rows', async (t) => {
  const { db, secret } = await setup(t);
  const launch = async (moveUntil) => {
    const app = makeServer({
      db,
      dist: '.',
      publicUrl: primary,
      moveUntil,
      syncEnv: {},
      jwtSecret: token(),
    });
    await new Promise((resolve) => app.listen(0, '127.0.0.1', resolve));
    t.after(() => app.close());
    return (origin, path, cookie = '', postFrom) =>
      new Promise((resolve, reject) => {
        const req = request(
          {
            host: '127.0.0.1',
            port: app.address().port,
            path,
            method: postFrom ? 'POST' : 'GET',
            headers: {
              host: new URL(origin).host,
              cookie,
              ...(postFrom ? { 'content-type': 'application/json', origin: postFrom } : {}),
            },
          },
          (res) => {
            let body = '';
            res.setEncoding('utf8');
            res.on('data', (s) => {
              body += s;
            });
            res.on('end', () => resolve({ status: res.statusCode, body, headers: res.headers }));
          },
        );
        req.on('error', reject);
        req.end(postFrom ? '{}' : '');
      });
  };
  const start = '/api/auth/move/start';
  const disabled = await launch(NaN);
  assert.equal((await disabled(primary, start, '', primary)).status, 404);
  const call = await launch(Date.now() + 60000);
  assert.equal((await call(primary, start, '', legacy)).status, 403);
  assert.equal((await call(legacy, start, '', legacy)).status, 404);
  assert.equal((await call('https://example.org', start, '', primary)).status, 404);
  const first = await call(primary, start, '', primary);
  assert.equal(first.status, 200);
  const proof = first.headers['set-cookie'][0];
  assert.match(proof, /^__Host-mr_move=.+Secure; HttpOnly; SameSite=Lax; Path=\//);
  const path = '/api/auth/move/check?k=' + JSON.parse(first.body).hop;
  const cookie = 'virgin42_session=' + secret;
  assert.equal((await call(primary, path, cookie)).status, 404);
  const old = await call(legacy, path, cookie);
  assert.equal(old.status, 200);
  assert.equal(old.headers['cache-control'], 'no-store');
  assert.equal(old.headers['referrer-policy'], 'no-referrer');
  assert.ok(!old.body.includes(secret));
  const finish = old.body.match(
    /https:\/\/master-running\.com(\/api\/auth\/move\/finish\?k=[\w-]{43})/,
  )[1];
  assert.equal((await call(legacy, finish, proof)).status, 404);
  const joined = await call(primary, finish, proof.split(';')[0]);
  assert.equal(joined.status, 200);
  assert.ok(!joined.body.includes(secret));
  const refresh = joined.headers['set-cookie'].find((c) => c.startsWith(cookie + ';'));
  assert.match(refresh, /Path=\/api\/auth\/; HttpOnly; SameSite=Lax; Max-Age=\d+; Secure/);
  assert.ok(Number(refresh.match(/Max-Age=(\d+)/)[1]) <= 2700);
  assert.equal((await call(primary, finish, proof)).headers['set-cookie'], undefined);
  assert.equal((await db.query('SELECT * FROM sessions')).rows.length, 1);
  assert.equal((await call(primary, '/api/auth/logout', cookie, primary)).status, 200);
  assert.equal((await call(legacy, '/api/auth/session', cookie)).body, 'null');
  const noUser = await call(primary, start, '', primary);
  const skipped = await call(
    legacy,
    '/api/auth/move/check?k=' + JSON.parse(noUser.body).hop,
    cookie,
  );
  assert.equal(skipped.status, 303);
  assert.equal(skipped.headers.location, primary + '/?mrReturn=1');
});

test('COROS keeps the registration used at authorization when refreshing either client', async (t) => {
  const { db, owner, secret } = await setup(t);
  const env = {
    VIRGIN42_SYNC_KEY: randomBytes(32).toString('hex'),
    VIRGIN42_COROS_CLIENT_ID: 'prior',
    VIRGIN42_COROS_PRIMARY_CLIENT_ID: 'next',
  };
  const calls = [];
  const mock = async (url, options) => {
    if (!url.endsWith('/oauth2/token')) throw Error('mock stops before any activity is downloaded');
    calls.push(options.body.get('client_id'));
    return Response.json({ access_token: token(), refresh_token: token(), expires_in: 5 });
  };
  const provider = makeConnections(db, new URL(primary), env, mock);
  for (const old of [true, false]) {
    const { url, browser } = await provider.start(owner, 'coros', digest(secret), old);
    const u = new URL(url);
    const client = old ? 'prior' : 'next';
    assert.equal(u.searchParams.get('client_id'), client);
    assert.equal(
      u.searchParams.get('redirect_uri'),
      (old ? legacy : primary) + '/api/sync/coros/callback',
    );
    u.searchParams.set('code', token());
    await provider.callback('coros', u, browser);
    assert.equal(calls.pop(), client);
    await assert.rejects(provider.pull(owner, 'coros'));
    assert.equal(calls.pop(), client);
  }
});
