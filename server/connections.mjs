import { primary, legacy } from './domain-move.mjs';
import {corosWindow} from './coros.mjs';
import {receiveSuuntoNotice,suuntoAccountHash} from './suunto.mjs';
import {storePrivate} from './private-routes.mjs';
import {stravaHooks,stravaId,stravaReachability} from './strava-webhook.mjs';
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { digest, HttpError, requireValue, token } from './validation.mjs';
import { sessionOwner } from './auth.mjs';
import { importTrainings } from './workspace.mjs';
import { services, upstream, ok, tokenRequest, cleanTokens, pullWorkouts } from './wearables.mjs';
const one = async (db, sql, args) => (await db.query(sql, args)).rows[0];
export function makeConnections(db, base, env = process.env, fetcher = fetch) {
  const key = /^[0-9a-f]{64}$/i.test(env.VIRGIN42_SYNC_KEY ?? '')
    ? Buffer.from(env.VIRGIN42_SYNC_KEY, 'hex')
    : null;
  const cfg = (id) => {
    requireValue(Object.hasOwn(services, id), 'Сервис неизвестен', 404);
    const p = 'VIRGIN42_' + id.toUpperCase() + '_';
    return {
      id: env[p + 'CLIENT_ID'],
      secret: env[p + 'CLIENT_SECRET'],
      key: env[p + 'SUBSCRIPTION_KEY'],
    };
  };
  const ready = (id) => {
    const c = cfg(id);
    return !!(key && c.id && (id === 'coros' || c.secret) && (id !== 'suunto' || c.key));
  };
  function seal(owner, id, v) {
    const iv = randomBytes(12),
      c = createCipheriv('aes-256-gcm', key, iv);
    c.setAAD(Buffer.from(owner + '/' + id));
    const b = Buffer.concat([c.update(JSON.stringify(v), 'utf8'), c.final()]);
    return [iv, c.getAuthTag(), b].map((x) => x.toString('base64url')).join('.');
  }
  function unseal(owner, id, v) {
    const [iv, tag, b] = v.split('.').map((s) => Buffer.from(s, 'base64url'));
    const d = createDecipheriv('aes-256-gcm', key, iv);
    d.setAAD(Buffer.from(owner + '/' + id));
    d.setAuthTag(tag);
    return JSON.parse(Buffer.concat([d.update(b), d.final()]).toString());
  }
  const redirect = (id, origin = base) => new URL('api/sync/' + id + '/callback', origin).href;
  const hooks=stravaHooks(db,base,key,cfg('strava'),fetcher);
  const network=stravaReachability(fetcher);
  const availability=()=>network.blocked()?'region':ready('strava')?'available':'configuration';
  const suuntoAvailability=()=>ready('suunto')?'available':'configuration';
  const suuntoNotice=(body,signature)=>receiveSuuntoNotice(db,key,env.VIRGIN42_SUUNTO_WEBHOOK_SECRET,body,signature);
  async function link(tx, owner, id, creds) {
    if (id==='suunto') {
      requireValue(typeof creds.refresh==='string' && creds.refresh.length>0,'Suunto не предоставила длительный доступ. Повтори подключение аккаунта',409);
      await tx.query(`INSERT INTO sync_links(owner_id,provider,credentials,suunto_user_hash,auto_sync,next_sync)
        VALUES($1,'suunto',$2,$3,true,now()) ON CONFLICT(owner_id,provider) DO UPDATE SET
        credentials=excluded.credentials,auto_sync=true,next_sync=now(),updated_at=now(),
        suunto_user_hash=excluded.suunto_user_hash,last_pull=NULL,last_success=NULL,last_error=NULL`,
        [owner,seal(owner,id,creds),suuntoAccountHash(key,creds.remote)]);
      await tx.query('DELETE FROM suunto_notices WHERE owner_id=$1',[owner]);
      return;
    }
    if(id==='strava'){
      requireValue(stravaId(creds.remote)&&creds.refresh,'Strava не вернула спортсмена или длительный доступ. Подключи аккаунт снова',409);
      await tx.query(`INSERT INTO sync_links(owner_id,provider,credentials,strava_athlete,auto_sync,next_sync)
        VALUES($1,'strava',$2,$3,true,now()) ON CONFLICT(owner_id,provider) DO UPDATE
        SET credentials=excluded.credentials,strava_athlete=excluded.strava_athlete,strava_revision=sync_links.strava_revision+1,
        updated_at=now(),last_pull=NULL,auto_sync=true,next_sync=now(),last_error=NULL,last_success=NULL`,[owner,seal(owner,id,creds),stravaId(creds.remote)]);
      await tx.query("DELETE FROM private_service_runs WHERE owner_id=$1 AND provider='strava'",[owner]);
      return;
    }
    await tx.query(
      'INSERT INTO sync_links(owner_id,provider,credentials) VALUES($1,$2,$3) ON CONFLICT(owner_id,provider) DO UPDATE SET credentials=excluded.credentials,updated_at=now(),last_pull=NULL,auto_sync=false,next_sync=NULL,last_error=NULL,last_success=NULL',
      [owner, id, seal(owner, id, creds)],
    );
  }
  async function status(owner) {
    const push=ready('strava')?await one(db,'SELECT subscription_id FROM strava_push_apps WHERE client_id=$1',[cfg('strava').id]):null;
    const { rows } = await db.query(
      'SELECT provider,auto_sync,last_success,last_error FROM sync_links WHERE owner_id=$1',
      [owner],
    );
    return Object.fromEntries(
      Object.keys(services).map((id) => {
        const l = rows.find((r) => r.provider === id);
        return [
          id,
          {
            ready: ready(id)&&(id!=='strava'||!network.blocked()),
            connected: !!l,
            lastPull: l?.last_success ?? null,
            automatic: l?.auto_sync ?? false,
            ...(id==='strava'?{webhook:!!push?.subscription_id,availability:availability()}:{}),
            ...(id==='suunto'?{availability:suuntoAvailability(),webhook:!!env.VIRGIN42_SUUNTO_WEBHOOK_SECRET}:{}),
            error: l?.last_error ?? null,
          },
        ];
      }),
    );
  }
  async function start(owner, id, sid, oldClient = false) {
    requireValue(id!=='strava'||!network.blocked(),'Strava ограничивает доступ из региона сервера',503);
    requireValue(ready(id), 'Облачное подключение пока не настроено', 503);
    const c = cfg(id),
      s = services[id],
      state = token(),
      browser = token();
    const movedCoros = id === 'coros' && base.origin === primary;
    const returnUrl = redirect(id, movedCoros && oldClient ? legacy : base);
    if (movedCoros && !oldClient) {
      requireValue(env.VIRGIN42_COROS_PRIMARY_CLIENT_ID, 'Подключение COROS временно недоступно', 503);
      c.id = env.VIRGIN42_COROS_PRIMARY_CLIENT_ID;
    }
    const first = await one(
      db,
      `INSERT INTO sync_pending(owner_id,provider,state_hash,session_hash,browser_hash,expires_at) VALUES($1,$2,$3,$4,$5,now()+interval '10 minutes')
      ON CONFLICT(owner_id,provider) DO UPDATE SET state_hash=excluded.state_hash,session_hash=excluded.session_hash,browser_hash=excluded.browser_hash,device=NULL,next_poll=NULL,expires_at=excluded.expires_at
      WHERE sync_pending.expires_at < now()+interval '9 minutes 50 seconds' RETURNING owner_id`,
      [owner, id, digest(state), sid, digest(browser)],
    );
    requireValue(first, 'Подожди несколько секунд перед повторной попыткой', 429);
    const u = new URL(s.auth);
    const p = { response_type: 'code', client_id: c.id, redirect_uri: returnUrl, state };
    if (id === 'coros') {
      const verifier = token();
      p.code_challenge = createHash('sha256').update(verifier).digest('base64url');
      p.code_challenge_method = 'S256';
      p.resource = s.resource;
      await db.query('UPDATE sync_pending SET device=$3 WHERE owner_id=$1 AND state_hash=$2', [owner,digest(state),seal(owner,id,{verifier, clientId: c.id, returnUrl})]);
    }
    if (s.scope) p.scope = s.scope;
    u.search = new URLSearchParams(p).toString();
    return { url: u.href, browser };
  }
  async function callback(id, url, browser) {
    requireValue(ready(id), 'Подключение недоступно', 400);
    const state = url.searchParams.get('state');
    requireValue(
      state?.length === 43 && browser?.length === 43,
      'Ссылка подтверждения устарела',
      400,
    );
    const pending = await one(
      db,
      'UPDATE sync_pending SET browser_hash=NULL WHERE provider=$1 AND state_hash=$2 AND browser_hash=$3 AND expires_at>now() RETURNING owner_id,session_hash,device',
      [id, digest(state), digest(browser)],
    );
    requireValue(
      pending && (await sessionOwner(db, pending.session_hash)) === pending.owner_id,
      'Авторизация истекла. Начни подключение снова',
      400,
    );
    if (url.searchParams.has('error')) return 'cancelled';
    const code = url.searchParams.get('code');
    requireValue(code && code.length <= 2048, 'Сервис не подтвердил вход');
    if (id === 'strava')
      requireValue(
        (url.searchParams.get('scope') ?? '').split(',').some(s=>s==='activity:read'||s==='activity:read_all'),
        'Для подключения нужен доступ к просмотру тренировок',
      );
    const c = cfg(id);
    const registration = id === 'coros' ? unseal(pending.owner_id,id,pending.device) : null;
    if (registration?.clientId) c.id = registration.clientId;
    const creds = cleanTokens(
        ok(
          await tokenRequest(fetcher, id, c, {
            grant_type: 'authorization_code',
            code,
            ...(id === 'coros' ? {code_verifier: registration.verifier} : {}),
            redirect_uri: registration?.returnUrl ?? redirect(id, id === 'coros' && base.origin === primary ? legacy : base),
          }),
        ),
        {},id,
      );
    if (id === 'polar') {
      const r = await upstream(fetcher, 'https://www.polaraccesslink.com/v3/users', {
        method: 'POST',
        headers: { authorization: 'Bearer ' + creds.access, 'content-type': 'application/json' },
        body: JSON.stringify({ 'member-id': pending.owner_id }),
      });
      if (r.status !== 409) ok(r);
    }
    await db.transaction(async (tx) => {
      const valid = await one(
        tx,
        'DELETE FROM sync_pending WHERE owner_id=$1 AND provider=$2 AND state_hash=$3 AND expires_at>now() RETURNING owner_id',
        [pending.owner_id, id, digest(state)],
      );
      requireValue(
        valid && (await sessionOwner(tx, pending.session_hash)) === pending.owner_id,
        'Подключение отменено',
        409,
      );
      if (id === 'coros') creds.clientId = c.id;
      await link(tx, pending.owner_id, id, creds);
    });
    return 'connected';
  }
  async function pull(owner, id, input, background=false) {
    const period=id==='coros'?corosWindow(input):undefined;
    requireValue(id!=='strava'||!network.blocked(),'Strava ограничивает доступ из региона сервера',503);
    requireValue(ready(id), 'Облачное подключение пока не настроено', 503);
    if(id==='strava')requireValue(!await one(db,'SELECT 1 FROM strava_push_apps WHERE client_id=$1 AND read_after>now()',[cfg(id).id]),'Достигнут лимит Strava. Повторим позже',429);
    const l = await one(
      db,
      "UPDATE sync_links SET last_pull=now() WHERE owner_id=$1 AND provider=$2 AND (NOT $3::boolean OR auto_sync) AND (last_pull IS NULL OR last_pull<now()-interval '30 seconds') RETURNING credentials,last_pull::text AS last_pull,strava_revision",
      [owner, id,background],
    );
    if (!l) {
      const exists = await one(db, 'SELECT 1 FROM sync_links WHERE owner_id=$1 AND provider=$2', [
        owner,
        id,
      ]);
      throw new HttpError(
        exists ? 429 : 409,
        exists ? 'Обновить можно через 30 секунд' : 'Сначала подключи аккаунт',
      );
    }
    let readingActivities=false;
    try{const c = cfg(id);
    let creds = unseal(owner, id, l.credentials);
    // Existing refresh tokens stay bound to the original COROS registration.
    if (id === 'coros' && creds.clientId) c.id = creds.clientId;
    if (creds.until < Date.now() + 60000) {
      requireValue(creds.refresh, 'Доступ истёк. Переподключи аккаунт', 409);
      creds = cleanTokens(
        ok(
          await tokenRequest(fetcher, id, c, {
            grant_type: 'refresh_token',
            refresh_token: creds.refresh,
          }),
        ),
        creds,
        id,
      );
      if (id === 'coros') creds.clientId = c.id;
      const updated = await one(
        db,
        'UPDATE sync_links SET credentials=$3 WHERE owner_id=$1 AND provider=$2 AND credentials=$4 RETURNING owner_id',
        [owner, id, seal(owner, id, creds), l.credentials],
      );
      requireValue(updated, 'Подключение изменилось. Повтори запрос', 409);
    }
    let known;
    if (id==='coros') known=new Set((await db.query('SELECT coros_label FROM trainings WHERE owner_id=$1 AND coros_label IS NOT NULL AND (coros_fit OR deleted_at IS NOT NULL) AND day BETWEEN $2::date-1 AND $3::date+1',[owner,period.start,period.end])).rows.map(x=>x.coros_label));
    if (id==='suunto') known=new Map((await db.query(`SELECT suunto_key,suunto_fit_after::text AS after,
      (deleted_at IS NOT NULL OR route IS NOT NULL OR suunto_fit_after='infinity') AS complete
      FROM trainings WHERE owner_id=$1 AND suunto_key IS NOT NULL
      AND (deleted_at IS NOT NULL OR route IS NOT NULL OR suunto_fit_after>now())`,[owner])).rows.map(r=>[r.suunto_key,r]));
    readingActivities=true;
    const notices=id==='suunto'?(await db.query('SELECT workout_key,received_at FROM suunto_notices WHERE owner_id=$1 AND NOT handled AND eligible_at<=now() ORDER BY received_at LIMIT 8',[owner])).rows:undefined;
    const runs = await pullWorkouts(fetcher,id,c,creds,period,known,notices);
    return await db.transaction(async (tx) => {
      await tx.query('SELECT id FROM accounts WHERE id=$1 FOR UPDATE', [owner]);
      const active = await one(
        tx,
        'SELECT credentials,strava_revision,auto_sync,last_pull=$3::timestamptz AS latest FROM sync_links WHERE owner_id=$1 AND provider=$2 FOR UPDATE',
        [owner, id,l.last_pull],
      );
      requireValue(
        active && active.latest && unseal(owner, id, active.credentials).access === creds.access && (!background||active.auto_sync) && (id!=='strava'||active.strava_revision===l.strava_revision),
        'Подключение изменилось',
        409,
      );
      if(id==='strava')await storePrivate(tx,owner,runs);
      const receipt={inserted:0,duplicates:0};
      if (id!=='strava') {
        for (let i=0;i<runs.length;i+=50) {
          const batch=await importTrainings(tx,owner,{accountId:owner,runs:runs.slice(i,i+50)},id);
          receipt.inserted+=batch.inserted;
          receipt.duplicates+=batch.duplicates;
        }
      }
      if (id==='suunto') {
        if (runs.handled.length) await tx.query('UPDATE suunto_notices SET handled=true WHERE owner_id=$1 AND workout_key=ANY($2::text[])',[owner,runs.handled]);
        for(const [key,when] of runs.delayed) await tx.query('UPDATE suunto_notices SET eligible_at=$3 WHERE owner_id=$1 AND workout_key=$2',[owner,key,when]);
        await tx.query("DELETE FROM suunto_notices WHERE owner_id=$1 AND received_at<now()-interval '31 days'",[owner]);
        if (active.auto_sync) await tx.query(`UPDATE sync_links SET next_sync=COALESCE($2::timestamptz,
          LEAST(now()+CASE WHEN $3 THEN interval '2 minutes' ELSE interval '1 hour' END,
          (SELECT GREATEST(min(eligible_at),now()+interval '2 minutes') FROM suunto_notices WHERE owner_id=$1 AND NOT handled HAVING count(*)>0)))
          WHERE owner_id=$1 AND provider='suunto'`,[owner,runs.retryAt,runs.moreFits]);
      }
      await tx.query(
        'UPDATE sync_links SET last_success=now(),last_error=NULL WHERE owner_id=$1 AND provider=$2',
        [owner, id],
      );
      return id === 'strava' ? { runs, privateOnly: true } : { ...receipt, privateOnly: false,
        ...(id==='suunto'?{files:runs.files,pending:runs.pending}:{}),
        ...(id==='coros'?{period,files:runs.files??0,skipped:runs.skipped??0,notice:runs.notice??null}:{}) };
    });
    }catch(e){
      if(id==='strava'){
        if(e.retryAt)await db.query('INSERT INTO strava_push_apps(client_id,read_after) VALUES($1,$2) ON CONFLICT(client_id) DO UPDATE SET read_after=GREATEST(strava_push_apps.read_after,excluded.read_after)',[cfg(id).id,e.retryAt]);
        if(e.invalidGrant||(readingActivities&&e.upstreamStatus===401))await db.query('DELETE FROM sync_links WHERE owner_id=$1 AND provider=$2 AND last_pull=$3 AND strava_revision=$4',[owner,id,l.last_pull,l.strava_revision]);
      }
      if(id==='coros'||id==='strava'||id==='suunto'){const msg=e instanceof HttpError?e.message:'Не удалось прочитать ответ сервиса';await db.query('UPDATE sync_links SET last_error=$3 WHERE owner_id=$1 AND provider=$2 AND last_pull=$4 AND ($2<>\'strava\' OR strava_revision=$5)',[owner,id,msg,l.last_pull,l.strava_revision]);}
      if(id==='suunto' && (e.invalidGrant || (readingActivities && e.upstreamStatus===401)))
        await db.query("DELETE FROM sync_links WHERE owner_id=$1 AND provider='suunto' AND last_pull=$2",[owner,l.last_pull]);
      throw e;
    }
  }
  async function automatic(owner, id, enabled) {
    requireValue(
      ready(id) && ['coros', 'suunto', 'polar','strava'].includes(id) && typeof enabled === 'boolean',
      'Автообновление недоступно',
    );
    if(id==='strava'){
      await db.transaction(async tx=>{
        const row=await one(tx,"SELECT credentials FROM sync_links WHERE owner_id=$1 AND provider='strava' FOR UPDATE",[owner]);
        requireValue(row,'Сначала подключи аккаунт',409);
        const remote=stravaId(unseal(owner,id,row.credentials).remote);
        requireValue(!enabled||remote,'Подключи Strava заново для автоматической синхронизации',409);
        await tx.query(`UPDATE sync_links SET strava_athlete=$2,auto_sync=$3,strava_revision=strava_revision+1,last_error=NULL,
          next_sync=CASE WHEN $3 THEN GREATEST(now(),last_pull+interval '31 seconds') END WHERE owner_id=$1 AND provider='strava'`,[owner,remote,enabled]);
      });
      return {ok:true};
    }
    requireValue(
      await one(
        db,
        'UPDATE sync_links SET auto_sync=$3,next_sync=CASE WHEN $3 THEN now() ELSE NULL END WHERE owner_id=$1 AND provider=$2 RETURNING owner_id',
        [owner, id, enabled],
      ),
      'Сначала подключи аккаунт',
      409,
    );
    return { ok: true };
  }
  async function tick() {
    if (!key) return;
    await db.query("DELETE FROM private_service_runs WHERE fetched_at<=now()-interval '7 days'");
    const row = await one(
      db,
      `UPDATE sync_links s SET next_sync=now()+CASE WHEN s.provider IN('coros','strava') THEN interval '6 hours' ELSE interval '1 hour' END
      FROM (SELECT owner_id,provider FROM sync_links WHERE auto_sync AND next_sync<=now() AND
        (provider IN ('coros','polar','suunto') OR (provider='strava' AND $1::boolean AND NOT EXISTS
          (SELECT 1 FROM strava_push_apps WHERE client_id=$2 AND read_after>now())))
        AND (last_pull IS NULL OR last_pull<now()-interval '30 seconds')
        ORDER BY next_sync,owner_id,provider LIMIT 1 FOR UPDATE SKIP LOCKED) j
      WHERE s.owner_id=j.owner_id AND s.provider=j.provider RETURNING s.owner_id,s.provider,s.strava_revision`,
      [ready('strava')&&!network.blocked(),cfg('strava').id??''],
    );
    if (!row) return;
    try {
      await pull(row.owner_id, row.provider,undefined,true);
    } catch (e) {
      await db.query(
        "UPDATE sync_links SET last_error=$3,next_sync=CASE WHEN $2 IN ('strava','suunto') THEN COALESCE($5::timestamptz,now()+interval '10 minutes') ELSE now()+interval '2 hours' END WHERE owner_id=$1 AND provider=$2 AND auto_sync AND ($2<>'strava' OR strava_revision=$4)",
        [
          row.owner_id,
          row.provider,
          e instanceof HttpError ? e.message : 'Связь с сервисом прервалась',
          row.strava_revision,e.retryAt??null,
        ],
      );
    }
  }
  async function disconnect(owner, id) {
    cfg(id);
    await db.transaction(async (tx) => {
      await tx.query('DELETE FROM sync_pending WHERE owner_id=$1 AND provider=$2', [owner, id]);
      await tx.query('DELETE FROM sync_links WHERE owner_id=$1 AND provider=$2', [owner, id]);
    });
    return { ok: true };
  }
  return { status, start, pull, disconnect, callback, automatic, tick,hooks,network,availability,suuntoAvailability,suuntoNotice };
}
