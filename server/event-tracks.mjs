import { recordId, requireValue } from './validation.mjs';
export async function consentEventTracks(tx, owner, c) {
  requireValue(typeof c.enabled === 'boolean', 'Проверь настройку маршрутов');
  const result = await tx.query(
    'UPDATE event_members SET share_tracks=$3 WHERE event_id=$1 AND user_id=$2 RETURNING event_id',
    [recordId(c.id), owner, c.enabled],
  );
  requireValue(result.rows.length, 'Эта настройка доступна участнику забега', 403);
}
export async function eventTracks(db, owner, id, after) {
  const eid = recordId(id);
  requireValue(
    (await db.query(`SELECT 1 FROM event_members em JOIN run_events e ON em.event_id=e.id WHERE em.event_id=$1 AND em.user_id=$2 AND (e.audience IS DISTINCT FROM 'group' OR e.author_id=$2 OR EXISTS(SELECT 1 FROM memberships m WHERE m.user_id=$2 AND (m.group_id=e.group_id OR EXISTS(SELECT 1 FROM event_scoring_groups eg WHERE eg.event_id=e.id AND eg.group_id=m.group_id AND eg.accepted_at IS NOT NULL))))`, [eid, owner]))
      .rows.length,
    'Маршруты доступны участникам забега',
    403,
  );
  const rows = (
    await db.query(
      "SELECT t.id,t.route,a.name,m.user_id FROM trainings t JOIN event_members m ON m.event_id=t.event_id AND m.user_id=t.owner_id AND m.share_tracks JOIN accounts a ON a.id=m.user_id WHERE t.event_id=$1 AND t.deleted_at IS NULL AND NOT a.hide_map_runs AND t.share_route AND (t.public_route OR t.owner_id=$3 OR EXISTS(SELECT 1 FROM memberships mine JOIN memberships peer USING(group_id) WHERE mine.user_id=$3 AND peer.user_id=t.owner_id)) AND t.route IS NOT NULL AND lower(coalesce(t.import_vendor,''))<>'strava' AND t.id>$2 ORDER BY t.id LIMIT 21",
      [eid, after ? recordId(after) : '', owner],
    )
  ).rows;
  return {
    items: rows
      .slice(0, 20)
      .map((x) => ({ id: x.id, route: x.route, name: x.name, userId: x.user_id })),
    next: rows.length > 20 ? rows[19].id : null,
  };
}
