import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { digest, token, requireValue } from './validation.mjs';
import { sessionOwner } from './auth.mjs';

export const primary = 'https://master-running.com';
export const legacy = 'https://vergin42.ru';
const lifetime = 90;
const proofKey = (proof) =>
  createHash('sha256')
    .update('mr-move-v1:' + proof)
    .digest();
const valid = /^[a-zA-Z0-9_-]{43}$/;
const proofCookie = (value, age) =>
  '__Host-mr_move=' + value + '; Secure; HttpOnly; SameSite=Lax; Path=/; Max-Age=' + age;

// Single-process, bounded handoffs. The existing session (including expiry and
// revocation) stays authoritative. Neither a link nor the transient map alone
// can be used to recover a session. No accounts or sessions are inserted.
export function domainMove(db, now = Date.now) {
  const pending = new Map();
  function remember(key, item) {
    const hash = digest(key);
    const timer = setTimeout(() => pending.delete(hash), Math.max(1, item.until - now()));
    timer.unref();
    pending.set(hash, { ...item, timer });
  }
  function take(key, step) {
    if (!key || !valid.test(key)) return;
    const hash = digest(key);
    const item = pending.get(hash);
    if (!item || item.step !== step) return;
    pending.delete(hash);
    clearTimeout(item.timer);
    if (item.until > now()) return item;
  }
  return {
    async start(existing) {
      if (existing && (await sessionOwner(db, digest(existing)))) return null;
      const time = now();
      for (const [id, item] of pending) if (item.until <= time) pending.delete(id);
      requireValue(pending.size < 512, 'Попробуй ещё раз через минуту', 429);
      const proof = token(),
        hop = token();
      remember(hop, {
        step: 'check',
        proof: digest(proof),
        key: proofKey(proof),
        until: time + lifetime * 1000,
      });
      return { hop, cookie: proofCookie(proof, lifetime) };
    },
    async check(hop, secret) {
      const item = take(hop, 'check');
      if (!item || !secret) return null;
      const owner = await sessionOwner(db, digest(secret));
      if (!owner) return null;
      const localKey = token();
      const ticket = token();
      const iv = randomBytes(12);
      const cipher = createCipheriv('aes-256-gcm', item.key, iv);
      cipher.setAAD(Buffer.from(item.proof));
      const data = Buffer.concat([cipher.update(secret, 'ascii'), cipher.final()]);
      item.key.fill(0);
      remember(ticket, {
        step: 'finish',
        proof: item.proof,
        until: item.until,
        iv,
        data,
        tag: cipher.getAuthTag(),
        localKey,
        owner,
      });
      return { ticket, localKey, owner };
    },
    async finish(ticket, proof, existing) {
      const item = take(ticket, 'finish');
      if (!item || !proof || digest(proof) !== item.proof) return null;
      if (existing && (await sessionOwner(db, digest(existing)))) return null;
      const cipher = createDecipheriv('aes-256-gcm', proofKey(proof), item.iv);
      cipher.setAAD(Buffer.from(item.proof));
      cipher.setAuthTag(item.tag);
      const secret = Buffer.concat([cipher.update(item.data), cipher.final()]).toString('ascii');
      const { rows } = await db.query(
        'SELECT floor(extract(epoch from (expires_at - now()))) AS remaining FROM sessions WHERE token_hash=$1 AND expires_at>now()',
        [digest(secret)],
      );
      const remaining = Number(rows[0]?.remaining);
      return remaining > 0
        ? { secret, remaining, owner: item.owner, localKey: item.localKey }
        : null;
    },
    clear: proofCookie('', 0),
  };
}

// This function runs only inside the two no-store top-level transition pages.
// Keep drafts on the device: encrypted URL fragments never reach either server.
async function copyLocal(owner, localKey, dest, fromOld) {
  const allow = (name) => {
    const draft = 'virgin42.running.draft.' + owner;
    return (
      [
        'masterrunning.language',
        'virgin42.invite.install.v1',
        'virgin42.chart.v1.' + owner + '.distance',
        'virgin42.chart.v1.' + owner + '.competition',
        'v42.map.layer.' + owner,
        'virgin42.local-track.' + owner,
        'virgin42.gps.' + owner + '.targets',
        draft,
      ].includes(name) ||
      (name.startsWith(draft + '.') && /^\.\d{4}-\d{2}-\d{2}$/.test(name.slice(draft.length)))
    );
  };
  const gps = 'virgin42.gps.' + owner;
  const bytes = (s) =>
    Uint8Array.from(atob(s.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));
  let target = dest;
  try {
    const key = await crypto.subtle.importKey('raw', bytes(localKey), 'AES-GCM', false, [
      'encrypt',
      'decrypt',
    ]);
    if (fromOld) {
      const list = [];
      const run = sessionStorage.getItem(gps);
      if (run) list.push([gps, run]);
      for (let i = 0; i < localStorage.length; i++) {
        const name = localStorage.key(i);
        if (name && allow(name)) list.push([name, localStorage.getItem(name)]);
      }
      if (!list.length) return;
      const plain = new TextEncoder().encode(JSON.stringify(list));
      if (plain.length > 1000000) return;
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const box = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plain));
      let s = String.fromCharCode(...iv);
      for (let i = 0; i < box.length; i += 8192)
        s += String.fromCharCode(...box.subarray(i, i + 8192));
      target += '#carry=' + btoa(s).replaceAll('+', '-').replaceAll('/', '_');
    } else if (location.hash.startsWith('#carry=')) {
      const blob = bytes(location.hash.slice(7));
      history.replaceState(null, '', '/');
      const plain = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: blob.slice(0, 12) },
        key,
        blob.slice(12),
      );
      for (const [name, value] of JSON.parse(new TextDecoder().decode(plain))) {
        if (typeof name !== 'string' || typeof value !== 'string' || (!allow(name) && name !== gps))
          continue;
        const store = name === gps ? sessionStorage : localStorage;
        if (store.getItem(name) === null) store.setItem(name, value);
      }
    }
  } catch {
    /* Private mode, invalid fragment or quota limit. Keep original data untouched. */
  } finally {
    location.replace(target);
  }
}

export function movePage(res, { owner, localKey, ticket }, destination) {
  requireValue(/^[\w-]{1,100}$/.test(owner) && valid.test(localKey), 'Ошибка перехода');
  const nonce = token();
  const args = [owner, localKey, destination, !!ticket].map((v) => JSON.stringify(v)).join(',');
  res.writeHead(200, {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
    'Referrer-Policy': 'no-referrer',
    'X-Robots-Tag': 'noindex, nofollow',
    'Content-Security-Policy':
      "default-src 'none'; base-uri 'none'; frame-ancestors 'none'; script-src 'nonce-" +
      nonce +
      "'",
  });
  res.end(
    '<!doctype html><meta charset="utf-8"><meta name="color-scheme" content="light dark"><title>MasterRunning</title><script nonce="' +
      nonce +
      '">(' +
      copyLocal.toString() +
      ')(' +
      args +
      ')</script>',
  );
}
