import { timingSafeEqual } from 'node:crypto';
import { digest, token, requireValue } from './validation.mjs';
import { importTrainings } from './workspace.mjs';
import { freezeParticipation } from './competitions.mjs';
import { metres, shortTrack, validPoint } from '../src/domain/tracks.ts';

const provider = 'apple-health-export';
const ownerPattern = '[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}';
const bearer = new RegExp(`^Bearer (mr_aw_(${ownerPattern})\\.([A-Za-z0-9_-]{43}))$`, 'i');
const one = async (db, sql, values) => (await db.query(sql, values)).rows[0];
const object = value => value && typeof value === 'object' && !Array.isArray(value);
const normalized = value => typeof value === 'string' ? value.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '') : '';
const first = (record, names) => names.map(name => record?.[name]).find(value => value !== undefined && value !== null);
const number = value => typeof value === 'number' ? value : typeof value === 'string' && value.trim() ? Number(value) : NaN;

function checkLink(link, hash) {
  requireValue(link && /^[0-9a-f]{64}$/.test(link.credentials) &&
    timingSafeEqual(Buffer.from(link.credentials, 'hex'), Buffer.from(hash, 'hex')), 'Неверный ключ Apple Watch', 401);
}

export async function appleWatchGuard(db, authorization) {
  const match = typeof authorization === 'string' && bearer.exec(authorization);
  requireValue(match, 'Неверный ключ Apple Watch', 401);
  const owner = match[2].toLowerCase(), hash = digest(match[1]);
  const link = await one(db, 'SELECT credentials FROM sync_links WHERE owner_id=$1 AND provider=$2', [owner, provider]);
  checkLink(link, hash);
  return { owner, hash };
}

export async function appleWatchStatus(db, owner) {
  const row = await one(db, 'SELECT last_pull,last_success,last_error FROM sync_links WHERE owner_id=$1 AND provider=$2', [owner, provider]);
  return { linked: !!row, receivedAt: row?.last_pull ?? null, syncedAt: row?.last_success ?? null,
    error: row?.last_error ? 'format' : null };
}

export async function appleWatchManage(db, owner, action) {
  requireValue(action === 'connect' || action === 'disconnect', 'Проверь действие');
  return db.transaction(async tx => {
    requireValue(await one(tx, 'SELECT id FROM accounts WHERE id=$1 FOR UPDATE', [owner]), 'Войди в свой аккаунт', 401);
    if (action === 'disconnect') {
      await tx.query('DELETE FROM sync_links WHERE owner_id=$1 AND provider=$2', [owner, provider]);
      return appleWatchStatus(tx, owner);
    }
    const secret = `mr_aw_${owner}.${token()}`;
    await tx.query(`INSERT INTO sync_links(owner_id,provider,credentials) VALUES($1,$2,$3)
      ON CONFLICT(owner_id,provider) DO UPDATE SET credentials=excluded.credentials,updated_at=now(),
      auto_sync=false,next_sync=NULL,last_pull=NULL,last_success=NULL,last_error=NULL`, [owner, provider, digest(secret)]);
    return { ...await appleWatchStatus(tx, owner), token: secret };
  });
}

const workoutKeys = new Set(['workout','workouts','workoutsessions','workoutsamples','workoutrecords','hkworkouttype','hkworkouttypeidentifier']);
const wrapperKeys = new Set(['data','payload','export','exportdata','healthdata','metrics','sections','samples','records','items','results','entries','values','activities']);
const workoutTypeFields = ['workoutActivityType','activityType','activityTypeName','workoutActivityTypeName','workoutType','activityName','activity','sport','sportType','type','name','activityTypeRawValue','workout_activity_type','activity_type'];
const startFields = ['startDate','startTime','start','startTimestamp','startedAt','start_date','start_time'];
const endFields = ['endDate','endTime','end','endTimestamp','endedAt','end_date','end_time'];
function workoutRecord(value) { return object(value?.workout) ? { ...value, ...value.workout } : value; }
function looksLikeWorkout(value) {
  const record = workoutRecord(value);
  return object(record) && first(record, startFields) !== undefined && first(record, workoutTypeFields) !== undefined;
}

// The documented Health Auto Export envelope and the common raw HealthKit
// record envelopes are handled. Only explicit workout records are considered.
function workoutList(input) {
  function find(value, fromWorkout, depth) {
    if (depth > 5) return null;
    if (Array.isArray(value)) {
      if ((fromWorkout && !value.length) || value.some(looksLikeWorkout)) return value;
      for (const child of value.slice(0, 80)) {
        if (!object(child)) continue;
        const kind = normalized(first(child, ['metric','identifier','type','name','id','key']));
        if (workoutKeys.has(kind)) { const found = find(child, true, depth + 1); if (found) return found; }
      }
      return fromWorkout && value.every(object) ? value : null;
    }
    if (!object(value)) return null;
    if (looksLikeWorkout(value)) return [value];
    for (const [key, child] of Object.entries(value)) {
      if (workoutKeys.has(normalized(key))) { const found = find(child, true, depth + 1); if (found) return found; }
    }
    for (const [key, child] of Object.entries(value)) {
      if (wrapperKeys.has(normalized(key))) { const found = find(child, fromWorkout, depth + 1); if (found) return found; }
    }
    return null;
  }
  return find(input, false, 0);
}

function sport(record) {
  const values = workoutTypeFields.flatMap(field => {
    const value = record[field];
    return object(value) ? ['name','rawValue','value','type','identifier'].map(key => value[key]) : [value];
  });
  const kinds = values.map(value => typeof value === 'number' ? String(value) : normalized(value)).filter(Boolean);
  if (kinds.some(kind => ['running','run','hkworkoutactivitytyperunning','outdoorrun','outdoorrunning','runningoutdoor','indoorrun','indoorrunning','runningindoor',
    'trailrunning','treadmillrunning','бег','бегнаулице','бегвпомещении','бегнадорожке','ランニング','屋外ランニング','屋内ランニング','37'].includes(kind))) return 'running';
  if (kinds.some(kind => /^\d+$/.test(kind) || (kind.startsWith('hkworkoutactivitytype') && kind !== 'hkworkoutactivitytype') ||
    /^(?:walking|walk|cycling|bike|biking|swimming|swim|hiking|hike|yoga|pilates|strength|functionalstrength|traditionalstrength|rowing|elliptical|dance|mixedcardio|crosscountry|skiing|ходьба|велосипед|плавание|йога)/.test(kind))) return 'other';
  const explicit = workoutTypeFields.filter(field => field !== 'name' && field !== 'type')
    .some(field => { const v = record[field]; return typeof v === 'number' || typeof v === 'string' && !['','workout','workouts','activity','hkworkouttype','hkworkoutactivitytype'].includes(normalized(v)); });
  if (explicit) return 'other';
  return 'unknown';
}

function time(value) {
  if (typeof value === 'number') return Math.floor(value > 1e12 ? value / 1000 : value);
  if (typeof value === 'string' && /^\d{10,13}$/.test(value)) return time(Number(value));
  if (typeof value !== 'string' || !/(?:Z|[+-]\d{2}:?\d{2})$/i.test(value.trim())) return NaN;
  return Math.floor(Date.parse(value) / 1000);
}
function measure(value, unit, factors) {
  if (object(value)) {
    unit = first(value, ['unit','units','unitSymbol']) ?? unit;
    value = first(value, ['qty','value','quantity','sum','total','amount']);
  }
  const key = typeof unit === 'string' ? unit.toLowerCase().trim() : '';
  const factor = Object.hasOwn(factors,key) ? factors[key] : null;
  return factor ? number(value) * factor : NaN;
}
const distanceUnits = { m:1, meter:1, meters:1, metre:1, metres:1, km:1000, kilometer:1000, kilometers:1000,
  kilometre:1000, kilometres:1000, mi:1609.344, mile:1609.344, miles:1609.344, yd:0.9144, ft:0.3048 };
const durationUnits = { s:1, sec:1, second:1, seconds:1, min:60, minute:60, minutes:60, h:3600, hr:3600, hours:3600 };
const positive = values => values.find(value => Number.isFinite(value) && value > 0);

function workoutRoute(record) {
  const raw = first(record, ['route','routes','workoutRoute','workoutRoutes','routePoints','locations','gpsRoute']);
  function segments(value, depth = 0) {
    if (!value || depth > 4) return [];
    if (object(value)) {
      if (value.type === 'LineString' && Array.isArray(value.coordinates)) {
        return [value.coordinates.map(p => [number(p?.[1]), number(p?.[0])]).filter(validPoint)];
      }
      return segments(first(value, ['segments','points','locations','route','routes','coordinates']), depth + 1);
    }
    if (!Array.isArray(value)) return [];
    if (value.length && (Array.isArray(value[0]) && typeof value[0][0] === 'number' ||
      object(value[0]) && first(value[0], ['latitude','lat']) !== undefined)) {
      return [value.map(p => Array.isArray(p) ? [number(p[0]), number(p[1])] :
        [number(first(p, ['latitude','lat'])), number(first(p, ['longitude','lon','lng']))]).filter(validPoint)];
    }
    return value.flatMap(item => segments(item, depth + 1));
  }
  const points = segments(raw).filter(line => line.length > 1);
  let distance = 0;
  for (const line of points) for (let i = 1; i < line.length; i++) distance += metres(line[i - 1], line[i]);
  return { route: shortTrack(points), distance };
}

function normalizeWorkout(raw, documentedExport) {
  const record = workoutRecord(raw);
  if (!object(record)) return { invalid: true };
  const type = sport(record);
  if (type !== 'running') {
    // The Actually Free Health Data schema always uses the type field for the sport name.
    const other = type === 'other' || documentedExport && typeof record.type === 'string' && record.type.trim();
    return other ? { other: true } : { invalid: true };
  }
  const start = time(first(record, startFields));
  const end = time(first(record, endFields));
  const duration = positive([number(first(record, ['durationSec','durationSeconds','activeDurationSeconds','elapsedSeconds','duration_seconds','duration_sec','movingTime'])),
    number(first(record, ['durationMinutes','durationMin'])) * 60,
    measure(first(record, ['duration','activeDuration','elapsedTime']), first(record, ['durationUnit','durationUnits']) ?? 's', durationUnits), end - start]);
  const { route, distance: gps } = workoutRoute(record);
  const distance = positive([number(first(record, ['distanceM','distanceMeters','totalDistanceMeters','distance_meters','distance_m'])),
    number(first(record, ['distanceKm','totalDistanceKm','distance_km'])) * 1000,
    measure(first(record, ['distance','totalDistance','distanceWalkingRunning']), first(record, ['distanceUnit','totalDistanceUnit','distanceUnits']), distanceUnits), gps]);
  if (!Number.isInteger(start) || start < 631065600 || start > Date.now()/1000 + 300 || !duration || duration > 172800 ||
      !distance || distance > 1000000 || Math.round(distance) < 1 || Math.round(duration) < 1) return { invalid: true };
  const uuid = first(record, ['uuid','id','workoutId','healthId','workoutUUID','workout_id']);
  const healthId = typeof uuid === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(uuid)
    ? uuid.toUpperCase() : `export-${start}-${Number.isFinite(end) ? end : start + Math.round(duration)}`;
  return { run: { vendor: 'apple-health', healthId, start, durationSec: Math.round(duration), distanceM: Math.round(distance),
    ...(route.length ? { route } : {}) } };
}

function testMessage(input) {
  return input.test === true || input.isTest === true || input.testConnection === true ||
    ['test','connection','ping'].includes(normalized(input.test)) ||
    /^(?:test|ping|webhooktest|testwebhook|connectiontest|testconnection|healthdataexporttest|healthdataexportwebhooktest)$/.test(normalized(first(input, ['type','event','kind','action','message'])));
}
function diagnostic(input, workouts) {
  const keys = value => object(value) ? Object.keys(value).filter(key => /^[A-Za-z][A-Za-z0-9_]{0,40}$/.test(key)).slice(0, 24) : [];
  const shapes = [];
  function scan(value, path, depth) {
    if (depth > 4 || shapes.length >= 12) return;
    if (Array.isArray(value)) { if (object(value[0])) scan(value[0], path + '[]', depth + 1); return; }
    const fields = keys(value);
    if (!fields.length) return;
    shapes.push({ path, fields });
    for (const field of fields) if (wrapperKeys.has(normalized(field)) || workoutKeys.has(normalized(field))) scan(value[field], path + '.' + field, depth + 1);
  }
  scan(input, 'root', 0);
  const workout = keys(workoutRecord(workouts?.find(value => object(value))));
  return JSON.stringify({ shapes, workout }).slice(0, 1500);
}

export function normalizeAppleExport(input) {
  if (object(input) && testMessage(input)) return { test: true, runs: [], skipped: 0, invalid: 0 };
  const workouts = workoutList(input);
  if (!workouts) return { unknown: true, shape: diagnostic(input) };
  requireValue(workouts.length <= 500, 'Выбери меньший период синхронизации', 413);
  const documentedExport = input.schema === 'open-health-export/v1';
  const runs = [];
  let skipped = 0, invalid = 0;
  for (const raw of workouts) {
    const result = normalizeWorkout(raw, documentedExport);
    if (result.run) runs.push(result.run);
    else if (result.invalid) invalid++;
    else skipped++;
  }
  return { runs, skipped, invalid, shape: invalid ? diagnostic(input, workouts) : null };
}

export async function receiveAppleWatch(db, access, input) {
  const parsed = normalizeAppleExport(input);
  return db.transaction(async tx => {
    requireValue(await one(tx, 'SELECT id FROM accounts WHERE id=$1 FOR UPDATE', [access.owner]), 'Неверный ключ Apple Watch', 401);
    const link = await one(tx, 'SELECT credentials FROM sync_links WHERE owner_id=$1 AND provider=$2 FOR UPDATE', [access.owner, provider]);
    checkLink(link, access.hash);
    const error = parsed.unknown || parsed.invalid ? 'format:' + parsed.shape : null;
    await tx.query('UPDATE sync_links SET last_pull=now(),last_error=$3 WHERE owner_id=$1 AND provider=$2', [access.owner, provider, error]);
    if (parsed.unknown) return { status: 422, body: { ok: false, error: 'Формат сообщения Apple Watch требует проверки' } };
    if (parsed.test) return { status: 200, body: { ok: true, test: true } };
    let inserted = 0, duplicates = 0;
    if (parsed.runs.length) {
      await freezeParticipation(tx);
      for (let start = 0; start < parsed.runs.length; start += 50) {
        const receipt = await importTrainings(tx, access.owner, { accountId: access.owner, runs: parsed.runs.slice(start, start + 50) }, 'apple-health');
        inserted += receipt.inserted; duplicates += receipt.duplicates;
      }
    }
    if (!parsed.invalid || parsed.runs.length) await tx.query('UPDATE sync_links SET last_success=now() WHERE owner_id=$1 AND provider=$2', [access.owner, provider]);
    return { status: parsed.invalid ? 422 : 200, body: { ok: !parsed.invalid, inserted, duplicates, skipped: parsed.skipped, invalid: parsed.invalid } };
  });
}
