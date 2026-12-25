import {toolsRead,toolsWrite,readBeacon} from './running-tools.mjs';
import {startPair,confirmPair,finishPair,passwordSettings,changeOwnPassword,ownerPanel,ownerRequestRecovery} from './auth.mjs';
import {groupChallenges} from './challenges.mjs';
import {groupInbox,memberPlatform} from './group-requests.mjs';
import { activityMap, mapPhoto } from './activity-map.mjs';
import { clubFeed, reactToRun, saveClubRunPhoto, clubRunPhoto } from './club-feed.mjs';
import { listLeagues, leagueDetails, createLeague, changeLeagueEnrollment, finalizeLeagues } from './leagues.mjs';
import {placeSearch} from './map-places.mjs';
import {eventHostPhoto} from './events.mjs';
import {onlineRace} from './online-races.mjs';
import {reverseStart} from './near-place.mjs';
import { getDraft,contestHistory } from './contest-lifecycle.mjs';
import {isStickerFile} from './sport-art.mjs';
import {contestPreview,modPeople} from './club-access.mjs';
import {eventTracks} from './event-tracks.mjs';
import {contestPhoto} from './sport-art.mjs';
import {contestStarts,finalizeCompetitions} from './competitions.mjs';
import {contestAnalytics,contestContributions,followLead,contestLeadAlerts} from './contest-board.mjs';
import { domainMove, primary, legacy, movePage } from './domain-move.mjs';
import {todayInMoscow as contestDay} from '../src/domain/analytics.ts';
import {enrollAndroid,androidPulse} from './android-alerts.mjs';
import {eventAlerts} from './event-alerts.mjs';
import {newPush} from './push.mjs';
import {notices} from './team-tools.mjs';
import {coach} from './coach.mjs';
import {collectCalendar,calendarFeed} from './race-calendar.mjs';
import {chatPhoto} from './team-tools.mjs';
import {serveMap} from './map-file.mjs';
import {privateRuns,privateRoute} from './private-routes.mjs';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  login,
  logout,
  register,
  resetPassword,
  sendRecovery,
  sessionOwner,
  sessionSeconds,
} from './auth.mjs';
import { applyChange, importHealthRuns, invitePreview, snapshot, avatarFor, routeFor,groupRoutes } from './workspace.mjs';
import { accessSeconds, accessTokens } from './access.mjs';
import { isIP } from 'node:net';
import { digest, HttpError, requireValue } from './validation.mjs';
import { makeConnections } from './connections.mjs';
import { appleWatchGuard, appleWatchManage, appleWatchStatus, receiveAppleWatch } from './apple-watch.mjs';
const release = JSON.parse(await readFile(new URL('./release.json', import.meta.url), 'utf8'));

async function jsonBytes(req, limit) {
  requireValue(
    req.headers['content-type']?.split(';')[0] === 'application/json',
    'Нужен JSON',
    415,
  );
  requireValue(Number(req.headers['content-length'] ?? 0) <= limit, 'Слишком большой запрос', 413);
  let size = 0;
  const parts = [];
  for await (const part of req) {
    size += part.length;
    requireValue(size <= limit, 'Слишком большой запрос', 413);
    parts.push(part);
  }
  return Buffer.concat(parts);
}
async function jsonBody(req, limit=16384) {
  const bytes=await jsonBytes(req,limit);
  let value;
  try {
    value = JSON.parse(bytes.toString('utf8'));
  } catch {
    throw new HttpError(400, 'Проверь данные запроса');
  }
  requireValue(
    value && typeof value === 'object' && !Array.isArray(value),
    'Проверь данные запроса',
  );
  return value;
}
function json(res, status, value) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(value));
}
export function makeServer({
  db,
  dist,
  publicUrl,
  moveUntil = Date.parse(process.env.VIRGIN42_DOMAIN_MOVE_UNTIL ?? ''),
  deliverMail = null,
  rateLimit = 40,
  jwtSecret,
  trustLocalProxy = false,
  trustedProxyIp,
  syncEnv = process.env,
  syncFetch = fetch,
  ai = coach(db),
}) {
  const base = new URL(publicUrl);
  const moving = base.href === primary + '/' && Number.isFinite(moveUntil);
  const move = domainMove(db);
  requireValue(
    ['http:', 'https:'].includes(base.protocol) &&
      !base.username &&
      !base.password &&
      !base.hash &&
      !base.search &&
      /^\/(?:[A-Za-z0-9_-]+\/)*$/.test(base.pathname),
    'PUBLIC_URL должен заканчиваться на /',
  );
  if (trustedProxyIp && !isIP(trustedProxyIp))
    throw new Error('Некорректный адрес доверенного прокси');
  const tokens = accessTokens(jwtSecret);
  const push=newPush(db);
  const findStart=placeSearch();
  const sync = makeConnections(db, base, syncEnv, syncFetch);
  const cookie = (name, value, path, age) =>
    name +
    '=' +
    value +
    '; Path=' +
    base.pathname +
    path +
    '; HttpOnly; SameSite=Lax; Max-Age=' +
    age +
    (base.protocol === 'https:' ? '; Secure' : '');
  const accessCookie = (jwt, age = accessSeconds) => cookie('virgin42_access', jwt, 'api/', age);
  const refreshCookie = (secret, age = sessionSeconds) =>
    cookie('virgin42_session', secret, 'api/auth/', age);
  const attempts = new Map();
  const appleUploads = new Set();
  const http = createServer(async (req, res) => {
    try {
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Referrer-Policy', 'no-referrer');
      const url = new URL(req.url, base);
      const onOld = moving && Date.now() < moveUntil && req.headers.host === 'vergin42.ru';
      const onNew = moving && req.headers.host === 'master-running.com';
      requireValue(url.pathname.startsWith(base.pathname), 'Страница не найдена', 404);
      const path = url.pathname.slice(base.pathname.length),
        get = req.method === 'GET',
        post = req.method === 'POST';
      if((get||req.method==='HEAD')&&path==='maps/world-20261206-z5.pmtiles')return await serveMap(req,res,join(dist,path));
      if((get||req.method==='HEAD')&&path==='maps/regions-20261206.pmtiles'&&process.env.VIRGIN42_MAP_FILE)return await serveMap(req,res,process.env.VIRGIN42_MAP_FILE);
      if(get&&path==='.well-known/assetlinks.json')return json(res,200,[{relation:['delegate_permission/common.handle_all_urls'],target:{namespace:'android_app',package_name:'ru.vergin42.sport',sha256_cert_fingerprints:['46:7E:0C:B9:A6:20:0F:17:08:6D:D7:B9:65:C3:3E:93:1F:A4:E2:D6:5C:BA:64:7E:20:1E:4D:71:E3:AE:79:58']}}]);
      if (path.startsWith('api/')) {
        const route = path.slice(4);
        const watchImport = 'apple-watch/import';
        if (route === watchImport || route.startsWith(watchImport + '/')) {
          requireValue(post, 'Страница не найдена', 404);
          const authorization = route === watchImport ? req.headers.authorization : 'Bearer ' + route.slice(watchImport.length + 1);
          const access=await appleWatchGuard(db,authorization);
          requireValue(!appleUploads.has(access.owner) && appleUploads.size<3,'Повтори отправку позже',429);
          appleUploads.add(access.owner);
          try {
            let body;
            try { body=JSON.parse((await jsonBytes(req,8*1024*1024)).toString('utf8')); }
            catch(error) { if(error instanceof HttpError)throw error; throw new HttpError(400,'Проверь данные запроса'); }
            requireValue(body && typeof body==='object','Проверь данные запроса');
            const result=await receiveAppleWatch(db,access,body);
            return json(res,result.status,result.body);
          } finally { appleUploads.delete(access.owner); }
        }
        if(get&&route==='races')return json(res,200,await calendarFeed(db));
        if(get&&route==='sync/strava/availability')return json(res,200,{availability:sync.availability()});
        if(get&&route==='sync/suunto/availability')return json(res,200,{availability:sync.suuntoAvailability()});
        if(post&&route==='sync/suunto/webhook')return json(res,200,await sync.suuntoNotice(await jsonBytes(req,65536),req.headers['x-hmac-sha256-signature']));
        const pushRoute=/^sync\/strava\/webhook\/([A-Za-z0-9_-]{43})$/.exec(route);
        if(pushRoute&&(get||post)){
          sync.hooks.guard(pushRoute[1]);
          return json(res,200,get?sync.hooks.challenge(pushRoute[1],url.searchParams):await sync.hooks.receive(pushRoute[1],await jsonBody(req,8192)));
        }
        if (post)
          requireValue(
            (!req.headers.origin || req.headers.origin === (onOld ? legacy : base.origin)) &&
              req.headers['sec-fetch-site'] !== 'cross-site',
            'Недопустимый источник запроса',
            403,
          );
        if(post&&route==='live-position')return json(res,200,await readBeacon(db,await jsonBody(req,1024)));
        const secret = (req.headers.cookie ?? '').match(
          /(?:^|;\s*)virgin42_session=([A-Za-z0-9_-]{43})(?:;|$)/,
        )?.[1];
        const refreshHash = secret ? digest(secret) : null;
        const access = (req.headers.cookie ?? '').match(
          /(?:^|;\s*)virgin42_access=([A-Za-z0-9_.-]+)(?:;|$)/,
        )?.[1];
        if (route.startsWith('auth/move/')) {
          requireValue(Date.now() < moveUntil, 'Страница не найдена', 404);
          const k = url.searchParams.get('k');
          if (post && route === 'auth/move/start' && onNew) {
            requireValue(req.headers.origin === primary, 'Недопустимый источник запроса', 403);
            await jsonBody(req, 256);
            const handoff = await move.start(secret);
            if (handoff) res.setHeader('Set-Cookie', handoff.cookie);
            return json(res, 200, {hop: handoff?.hop ?? null});
          }
          requireValue(get && ((onOld && route === 'auth/move/check') ||
            (onNew && route === 'auth/move/finish')), 'Страница не найдена', 404);
          const target = primary + '/?mrReturn=1';
          if (onOld) {
            const transfer = await move.check(k, secret);
            if (transfer) return movePage(res, transfer, primary + '/api/auth/move/finish?k=' + transfer.ticket);
          } else {
            const proof = req.headers.cookie?.match(/(?:^|;\s*)__Host-mr_move=([A-Za-z0-9_-]{43})(?:;|$)/)?.[1];
            const result = await move.finish(k, proof, secret);
            if (result) res.setHeader('Set-Cookie', [move.clear,
              refreshCookie(result.secret, Math.min(sessionSeconds, result.remaining))]);
            if (result) return movePage(res, result, target);
          }
          res.writeHead(303, {'Cache-Control': 'no-store', Location: target});
          return res.end();
        }
        if (get && route === 'health') return json(res, 200, { service: 'Virgin42', ok: true });
        if (get && route === 'release') return json(res, 200, release);
        const syncRoute =
          /^sync\/(coros|suunto|polar|strava)\/(start|callback|pull|disconnect|automatic)$/.exec(
            route,
          );
        if (get && syncRoute?.[2] === 'callback') {
          const provider = syncRoute[1],
            key = 'virgin42_oauth_' + provider;
          const nonce = (req.headers.cookie ?? '')
            .split(/;\s*/)
            .find((s) => s.startsWith(key + '='))
            ?.slice(key.length + 1);
          const result = await sync.callback(provider, url, nonce);
          res.writeHead(303, {
            'Cache-Control': 'no-store',
            'Set-Cookie': cookie(key, '', 'api/sync/' + provider + '/', 0),
            Location: base.pathname + '?connections=' + provider + '&result=' + result,
          });
          return res.end();
        }
        if (post && ['auth/login','auth/register','auth/recover','auth/reset','auth/pair/start','auth/pair/finish','auth/pair/preview','auth/pair/approve','auth/password/change','auth/owner/recover'].includes(route)) {
          const remote = req.socket.remoteAddress ?? 'local';
          const forwarded = req.headers['x-real-ip'];
          const client =
            ((trustLocalProxy && ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(remote)) ||
              (trustedProxyIp && [trustedProxyIp, '::ffff:' + trustedProxyIp].includes(remote))) &&
            typeof forwarded === 'string' &&
            isIP(forwarded)
              ? forwarded
              : remote;
          const key = client + '|' + route;
          const time = Date.now();
          if (attempts.size >= 10000)
            for (const [k, v] of attempts) if (v.until <= time) attempts.delete(k);
          let limit = attempts.get(key);
          if (!limit || limit.until <= time) {
            requireValue(attempts.size < 10000 || limit, 'Попробуй позже', 429);
            limit = { n: 0, until: time + 600000 };
            attempts.set(key, limit);
          }
          requireValue(++limit.n <= rateLimit, 'Слишком много попыток. Попробуй позже', 429);
          const input = await jsonBody(req);
          const pairCookie=(v,seconds)=>cookie('virgin42_pair',v,'api/auth/pair/',seconds);
          const paired=(req.headers.cookie??'').match(/(?:^|;\s*)virgin42_pair=([A-Za-z0-9_-]{43})(?:;|$)/)?.[1];
          const accept=async(session,dropPair=false)=>{const hash=digest(session),owner=await sessionOwner(db,hash);requireValue(owner,'Войди снова',401);res.setHeader('Set-Cookie',[refreshCookie(session),accessCookie(await tokens.issue(owner,hash)),...(dropPair?[pairCookie('',0)]:[])]);return json(res,200,{ok:true})};
          if(route==='auth/pair/start'){const r=await startPair(db,input,req.headers['user-agent']??'',paired);res.setHeader('Set-Cookie',pairCookie(r.value,300));return json(res,200,{code:r.code})}
          if(route==='auth/pair/finish')return await accept(await finishPair(db,paired),true);
          if(['auth/pair/preview','auth/pair/approve','auth/password/change','auth/owner/recover'].includes(route)){
            const claims=await tokens.read(access),owner=claims&&await sessionOwner(db,claims.sid);
            requireValue(owner&&owner===claims.sub,'Войди в свой аккаунт',401);
            if(route==='auth/password/change')return await accept(await changeOwnPassword(db,owner,claims.sid,input));
            if(route==='auth/owner/recover')return json(res,200,await ownerRequestRecovery(db,owner,input,deliverMail,base.href));
            return json(res,200,await confirmPair(db,owner,claims.sid,input,route==='auth/pair/approve'));
          }
          if (route === 'auth/recover') {
            await sendRecovery(db, input, deliverMail, base.href);
            return json(res, 200, { ok: true });
          }
          if (route === 'auth/reset') {
            await resetPassword(db, input);
            return json(res, 200, { ok: true });
          }
          const session = await (route === 'auth/login' ? login : register)(db, input,memberPlatform(req.headers['user-agent']));
          const hash = digest(session);
          const owner = await sessionOwner(db, hash);
          requireValue(owner, 'Войди снова', 401);
          res.setHeader('Set-Cookie', [
            refreshCookie(session),
            accessCookie(await tokens.issue(owner, hash)),
          ]);
          return json(res, route === 'auth/login' ? 200 : 201, { ok: true });
        }
        if (post && route === 'auth/logout') {
          await jsonBody(req);
          const claims = await tokens.read(access);
          await logout(db, refreshHash ?? claims?.sid);
          res.setHeader('Set-Cookie', [refreshCookie('', 0), accessCookie('', 0)]);
          return json(res, 200, { ok: true });
        }
        if(get&&route.startsWith('contest-invites/')){const claims=await tokens.read(access);return json(res,200,await contestPreview(db,route.slice('contest-invites/'.length),claims&&await sessionOwner(db,claims.sid)))}
        if (get && route.startsWith('invites/'))
          return json(res, 200, await invitePreview(db, route.slice(8)));
        if (post && route === 'auth/health-runs') {
          return json(res, 200, await importHealthRuns(db, refreshHash, await jsonBody(req, 256 * 1024)));
        }
        if (post && route === 'auth/refresh') {
          await jsonBody(req);
          const owner = await sessionOwner(db, refreshHash);
          requireValue(owner, 'Войди в свой аккаунт', 401);
          res.setHeader('Set-Cookie', accessCookie(await tokens.issue(owner, refreshHash)));
          return json(res, 200, { ok: true });
        }
        if(get&&route==='notifications/pulse')return json(res,200,await androidPulse(db,req.headers.authorization));
        const claims = await tokens.read(access);
        let owner = claims && (await sessionOwner(db, claims.sid));
        if (owner !== claims?.sub) owner = null;
        if (get && route === 'auth/session' && !owner && refreshHash) {
          owner = await sessionOwner(db, refreshHash);
          if (owner)
            res.setHeader('Set-Cookie', accessCookie(await tokens.issue(owner, refreshHash)));
        }
        if (
          !owner &&
          get &&
          (route === 'auth/session' ||
            (route === 'session' && url.searchParams.get('optional') === '1'))
        )
          return json(res, 200, null);
        requireValue(owner, 'Войди в свой аккаунт', 401);
        if (get && route === 'apple-watch') return json(res,200,await appleWatchStatus(db,owner));
        if (post && route === 'apple-watch') {
          const result = await appleWatchManage(db,owner,(await jsonBody(req,1024)).action);
          return json(res,200,result.token ? { ...result, connectionUrl: new URL(`api/${watchImport}/${result.token}`,base).href } : result);
        }
        if(get&&route==='auth/password/settings')return json(res,200,await passwordSettings(db,owner,claims.sid));
        if(get&&route==='auth/owner/accounts')return json(res,200,await ownerPanel(db,owner,url.searchParams,deliverMail));
        if(post&&route==='notifications/android'){await jsonBody(req);return json(res,200,await enrollAndroid(db,owner,claims.sid))}
        if(get && route==='private-runs')return json(res,200,await privateRuns(db,owner));
        if(get && /^private-runs\/\d{1,19}$/.test(route))return json(res,200,await privateRoute(db,owner,route.slice(13)));
        if(route.startsWith('running-tools/')&&(get||post)){const area=route.slice('running-tools/'.length);return json(res,200,get?await toolsRead(db,owner,area,url.searchParams):await toolsWrite(db,owner,area,await jsonBody(req,32768)))}
        if(get&&route==='notices')return json(res,200,await notices(db,owner));
        if(get&&route==='push/key')return json(res,200,await push.publicKey());
        if(post&&route==='push')return json(res,200,await push.subscribe(owner,await jsonBody(req)));
        if(get&&route==='coach')return json(res,200,await ai.list(owner,url.searchParams.get('q')??''));
        if(get&&route.startsWith('coach/chats/'))return json(res,200,await ai.details(owner,route.slice(12)));
        if(post&&route==='coach/chats')return json(res,200,await ai.edit(owner,await jsonBody(req)));
        if(post&&route==='coach/stream')return await ai.stream(owner,await jsonBody(req),res);
        if (get && route === 'sync/status') return json(res, 200, await sync.status(owner));
        if (post && syncRoute && syncRoute[2] !== 'callback') {
          const input = await jsonBody(req);
          const [, id, action] = syncRoute;
          const result = await sync[action](
            owner,
            id,
            action === 'automatic' ? input.enabled : action==='pull'?input:claims.sid,
            onOld,
          );
          if (result.browser) {
            res.setHeader(
              'Set-Cookie',
              cookie('virgin42_oauth_' + id, result.browser, 'api/sync/' + id + '/', 600),
            );
            delete result.browser;
          }
          return json(res, 200, result);
        }
        if(get&&route.startsWith('contest-drafts/'))return json(res,200,await getDraft(db,owner,route.slice('contest-drafts/'.length)));
        if(get&&route.startsWith('contest-contributions/'))return json(res,200,await contestContributions(db,owner,route.slice('contest-contributions/'.length),url.searchParams.get('team'),url.searchParams.get('day'),undefined,url.searchParams.get('period')==='day'));
        if((get||post)&&route.startsWith('contest-board/')){const id=route.slice('contest-board/'.length);return json(res,200,get?await contestAnalytics(db,owner,id):await followLead(db,owner,id,(await jsonBody(req)).enabled))}
        if(get&&route.startsWith('contest-history/'))return json(res,200,await contestHistory(db,owner,route.slice('contest-history/'.length),url.searchParams.get('before')));
        if(get&&route.startsWith('contest-images/')){const bytes=await contestPhoto(db,route.slice('contest-images/'.length),owner);res.writeHead(200,{'Content-Type':'image/jpeg','Cache-Control':'private, no-cache'});return res.end(bytes)}
        if(get&&route.startsWith('chat-images/')){const img=await chatPhoto(db,owner,route.slice(12));res.writeHead(200,{'Content-Type':'image/jpeg','Cache-Control':'private, no-store'});return res.end(img)}
        if (get && route.startsWith('photos/')) {
          const jpeg = await avatarFor(db, owner, route.slice(7));
          res.writeHead(200, {
            'Content-Type': 'image/jpeg',
            'Cache-Control': 'private, no-store',
          });
          return res.end(jpeg);
        }
        if(get&&/^moderation\/(group|contest)\/[\w-]+$/.test(route)){const [,kind,id]=route.split('/');return json(res,200,await modPeople(db,owner,kind,id))}
        const hostPhoto=get&&/^event-hosts\/([\w-]{10,85})\/photo$/.exec(route);
        if(hostPhoto){const jpeg=await eventHostPhoto(db,owner,hostPhoto[1]);res.writeHead(200,{'Content-Type':'image/jpeg','Cache-Control':'private, no-store'});return res.end(jpeg)}
        if(get&&route.startsWith('event-tracks/'))return json(res,200,await eventTracks(db,owner,route.slice('event-tracks/'.length),url.searchParams.get('after')));
        if((get||post)&&route.startsWith('online-races/'))return json(res,200,await onlineRace(db,owner,route.slice('online-races/'.length),post?await jsonBody(req):null));
        if(get&&route.startsWith('group-challenges/'))return json(res,200,await groupChallenges(db,owner,route.slice(17),url.searchParams));
        if(get&&route.startsWith('group-access/'))return json(res,200,await groupInbox(db,owner,route.slice(13),url.searchParams));
        if(get&&route.startsWith('map-photos/')){const jpeg=await mapPhoto(db,owner,route.slice(11));res.writeHead(200,{'Content-Type':'image/jpeg','Cache-Control':'private, no-store'});return res.end(jpeg)}
        if(get&&route==='activity-map')return json(res,200,await activityMap(db,owner,url.searchParams));
        if(get&&/^club-feed-photos\/[\w-]+\/[\w-]+$/.test(route)){
          const [,group,run]=route.split('/'),jpeg=await clubRunPhoto(db,owner,group,run);
          res.writeHead(200,{'Content-Type':'image/jpeg','Cache-Control':'private, no-store'});return res.end(jpeg);
        }
        if(post&&/^club-feed\/[\w-]+\/photo$/.test(route))return json(res,200,await saveClubRunPhoto(db,owner,route.split('/')[1],await jsonBody(req,200*1024)));
        if(get&&route.startsWith('club-feed/'))return json(res,200,await clubFeed(db,owner,route.slice(10),url.searchParams));
        if(post&&route.startsWith('club-feed/'))return json(res,200,await reactToRun(db,owner,route.slice(10),await jsonBody(req,1024)));
        if(get&&route==='leagues')return json(res,200,await listLeagues(db,owner,url.searchParams));
        if(post&&route==='leagues')return json(res,200,await createLeague(db,owner,await jsonBody(req,4096)));
        if(get&&route.startsWith('leagues/'))return json(res,200,await leagueDetails(db,owner,route.slice(8),url.searchParams));
        if(post&&route.startsWith('leagues/'))return json(res,200,await changeLeagueEnrollment(db,owner,route.slice(8),await jsonBody(req,2048)));
        if(get&&route==='map-places')return json(res,200,findStart(url.searchParams));
        if(post&&route==='map-places/reverse')return json(res,200,reverseStart(await jsonBody(req,256)));
        if(get&&route.startsWith('group-routes/'))return json(res,200,await groupRoutes(db,owner,route.slice(12)));
        if (get && route.startsWith('routes/'))
          return json(res, 200, await routeFor(db, owner, route.slice(7)));
        if (get && (route === 'session' || route === 'auth/session'))
          return json(res, 200, await snapshot(db, owner));
        if (post && route === 'changes') {
          const input = await jsonBody(req, 256 * 1024);
          const receipt = await applyChange(db, owner, input.requestId, input.command,memberPlatform(req.headers['user-agent']));
          const current = await snapshot(db, owner);
          return json(res, 200, receipt ? { ...current, importResult: receipt } : current);
        }
        throw new HttpError(404, 'Метод не найден');
      }
      requireValue(get || req.method === 'HEAD', 'Метод не поддерживается', 405);
      let data, type;
      if (path === '' || path === 'index.html' || /^app(?:\/open)?\/?$/.test(path) || path==='stickers' || path==='stickers/' || path==='map' || path==='map/' || /^(?:join|event|contest)\/[A-Za-z0-9_-]+\/?$/.test(path)) {
        res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
        const html = await readFile(join(dist, 'index.html'), 'utf8');
        data = html.replace(
          '<head>',
          '<head><base href="' + base.pathname + '"><meta name="virgin42-api" content="api/">',
        );
        if ((onNew || onOld) && Date.now() < moveUntil)
          data = data.replace('<head>', '<head><meta name="mr-domain-move" content="1">');
        if(!/Virgin42\//.test(req.headers['user-agent']??'')&&!/^(?:map|stickers)\/?$/.test(path)&&!url.searchParams.has('demo')){
          const en = url.searchParams.get('lang') === 'en';
          data=data.replace('<div id="root"></div>','<div id="root"><main class="auth-page"><section class="auth-card"><strong>MasterRunning</strong><a class="button button-primary" href="/download/Virgin42.apk" download="MasterRunning.apk">' + (en ? 'Download for Android' : 'Скачать для Android') + '</a><noscript>' + (en ? 'Enable JavaScript to sign in.' : 'Для входа через браузер включи JavaScript.') + '</noscript></section></main></div>');
        }
        type = 'text/html; charset=utf-8';
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader(
          'Content-Security-Policy',
          "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://master-running.com/v42-winter.png https://tile.openstreetmap.org https://gibs.earthdata.nasa.gov; worker-src 'self'; connect-src 'self' blob:; frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'",
        );
      } else {
        const mapSource=path==='build-start-addresses.py'||path==='build-start-reverse.py';
        requireValue(
          mapSource || /^assets\/[A-Za-z0-9_.-]+\.(?:m?js|css|woff2|png)$/.test(path) || isStickerFile(path) || (path === 'favicon.svg' || path === 'favicon-winter.svg' || path === 'master-running-180.png' || path === 'v42-winter.png') || ['notifications-worker.js','sources.html','release-notes.html','acceptance.html','cities.json'].includes(path),
          'Страница не найдена',
          404,
        );
        data = await readFile(join(dist, path));
        if(mapSource)res.setHeader('Content-Disposition','attachment; filename="'+path+'"');
        type = mapSource?'text/plain; charset=utf-8':path.endsWith('.webp')?'image/webp':path.endsWith('.html')?'text/html; charset=utf-8':path.endsWith('.json')?'application/json; charset=utf-8':/\.m?js$/.test(path)
          ? 'text/javascript'
          : path.endsWith('.css')
            ? 'text/css'
            : path.endsWith('.svg')
              ? 'image/svg+xml'
              : path.endsWith('.png')
                ? 'image/png'
                : 'font/woff2';
        res.setHeader(
          'Cache-Control',
          (path.startsWith('assets/')||path.startsWith('stickers/v1/')) ? 'public,max-age=31536000,immutable' : 'no-cache',
        );
      }
      res.writeHead(200, { 'Content-Type': type });
      res.end(req.method === 'HEAD' ? undefined : data);
    } catch (error) {
      const status =
        error instanceof HttpError
          ? error.status
          : error.code === 'ENOENT'
            ? 404
            : error.code === '23505'
              ? 409
              : 500;
      if (status === 500) console.error('Virgin42 request failed', error.code ?? error.name);
      if (!res.headersSent)
        json(res, status, {
          error:
            error instanceof HttpError
              ? error.message
              : status === 404
                ? 'Страница не найдена'
                : status === 409
                  ? 'Такая запись уже существует'
                  : 'Не удалось выполнить запрос',
        });
      else res.end();
    }
  });
  http.requestTimeout = 20000;
  let syncing = false,gathering=false;
  let checkingStrava=false;
  let checkingLeagues=false;
  const probeStrava=base.protocol==='https:'&&[primary,legacy].includes(base.origin)&&syncEnv===process.env;
  if(probeStrava)void sync.network.check();
  const timer = setInterval(async () => {
    if(!checkingLeagues){checkingLeagues=true;void finalizeLeagues(db,contestDay()).catch(e=>console.error('MasterRunning leagues',e.code??e.name)).finally(()=>{checkingLeagues=false});}
    if(!checkingStrava){checkingStrava=true;void (async()=>{if(probeStrava)await sync.network.check();if(!sync.network.blocked())await sync.hooks.ensure()})().catch(()=>console.error('Virgin42 Strava subscription check unavailable')).finally(()=>{checkingStrava=false})}
    void db.query('DELETE FROM live_beacons WHERE expires_at<=now()').catch(()=>{});
    if(process.env.VIRGIN42_RACE_COLLECT==='1'&&!gathering){gathering=true;void collectCalendar(db).catch(e=>console.error('Virgin42 calendar',e.name)).finally(()=>{gathering=false})}
    if (syncing) return;
    syncing = true;
    try {
      await sync.tick();await eventAlerts(db);await contestStarts(db);await finalizeCompetitions(db,null,contestDay());await contestLeadAlerts(db);await push.tick();

    } catch (e) {
      console.error('Virgin42 sync unavailable', e.code ?? e.name);
    } finally {
      syncing = false;
    }
  }, 60000);
  timer.unref();
  http.on('close', () => clearInterval(timer));
  http.headersTimeout = 15000;
  return http;
}
