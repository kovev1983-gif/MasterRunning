import tzLookup from '@photostructure/tz-lookup';
import { readFile, mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';

const migrations = await Promise.all(
  [
    './schema.sql',
    './migrations/002-group-competitions.sql',
    './migrations/003-training-imports.sql',
    './migrations/004-profile-tracks-camps.sql',
    './migrations/005-connections.sql',
    './migrations/006-community.sql',
    './migrations/007-route-links.sql',
    './migrations/008-team-features.sql',
    './migrations/009-services.sql',
    './migrations/010-notifications.sql',
    './migrations/011-goals-alerts.sql',
    './migrations/012-contest-modes.sql',
    './migrations/013-sport-art.sql',
    './migrations/014-profile-camps.sql',
    './migrations/015-event-tracks.sql',
    './migrations/016-private-clubs.sql',
    './migrations/017-contest-lifecycle.sql',
    './migrations/018-group-organizations.sql',
    './migrations/019-group-invitations.sql',
    './migrations/020-coach-modes.sql',
    './migrations/021-group-challenges.sql',
    './migrations/022-shared-directories.sql',
    './migrations/023-event-pace.sql',
    './migrations/024-race-calendar.sql',
    './migrations/025-calendar-coverage.sql',
    './migrations/026-running-tools.sql',
    './migrations/027-personal-calendar.sql',
    './migrations/028-strava-auto.sql',
    './migrations/029-contest-lead.sql',
    './migrations/030-map-visibility.sql',
    './migrations/031-event-brief.sql',
    './migrations/032-suunto-sync.sql',
    './migrations/033-team-run.sql',
    './migrations/034-online-races.sql',
    './migrations/035-club-feed.sql',
    './migrations/036-running-leagues.sql',
  ].map((path) => readFile(new URL(path, import.meta.url), 'utf8')),
);

export async function openDatabase({ connectionString, directory } = {}) {
  let database;
  if (connectionString) {
    const { Pool } = await import('pg');
    const pool = new Pool({ connectionString, max: 10 });
    database = {
      query: (sql, params) => pool.query(sql, params),
      async transaction(work) {
        const client = await pool.connect();
        try {
          await client.query('BEGIN');
          const result = await work(client);
          await client.query('COMMIT');
          return result;
        } catch (error) {
          await client.query('ROLLBACK');
          throw error;
        } finally {
          client.release();
        }
      },
      close: () => pool.end(),
    };
  } else {
    const { PGlite } = await import('@electric-sql/pglite');
    if (directory) await mkdir(directory, { recursive: true });
    const local = new PGlite(directory ? resolve(directory) : 'memory://');
    await local.waitReady;
    database = {
      query: (sql, params) => local.query(sql, params),
      transaction: (work) => local.transaction(work),
      close: () => local.close(),
    };
  }
  try {
    await database.transaction(async (tx) => {
      if (connectionString) await tx.query('SELECT pg_advisory_xact_lock(716042)');
      await tx.query(
        'CREATE TABLE IF NOT EXISTS virgin42_migrations (version integer PRIMARY KEY)',
      );
      const { rows } = await tx.query(
        'SELECT version FROM virgin42_migrations ORDER BY version DESC LIMIT 1',
      );
      const installed = rows[0]?.version ?? 0;
      if (installed > migrations.length) throw new Error('Unsupported Virgin42 schema version');
      for (let i = installed; i < migrations.length; i++) {
        if (tx.exec) await tx.exec(migrations[i]);
        else await tx.query(migrations[i]);
        if(i+1===33){
          const zones=new Map();
          for(const e of (await tx.query('SELECT id,lat,lon FROM run_events WHERE lat BETWEEN -90 AND 90 AND lon BETWEEN -180 AND 180')).rows){
            const zone=tzLookup(e.lat,e.lon);
            if(zone==='Europe/Moscow')continue;
            if(!zones.has(zone))zones.set(zone,[]);
            zones.get(zone).push(e.id);
          }
          for(const [zone,ids] of zones)await tx.query('UPDATE run_events SET event_zone=$1 WHERE id=ANY($2::text[])',[zone,ids]);
        }
        await tx.query('INSERT INTO virgin42_migrations(version) VALUES ($1)', [i + 1]);
      }
    });
    return database;
  } catch (error) {
    await database.close();
    throw error;
  }
}
