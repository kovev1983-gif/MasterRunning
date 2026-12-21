CREATE TABLE club_run_reactions (
  group_id text NOT NULL,
  user_id text NOT NULL,
  training_id text NOT NULL REFERENCES trainings(id),
  reaction text NOT NULL CHECK (reaction IN ('fire','clap','heart','run','high-five','support')),
  changed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY(group_id,training_id,user_id),
  FOREIGN KEY(group_id,user_id) REFERENCES memberships(group_id,user_id) ON DELETE CASCADE
);
CREATE INDEX club_feed_shared_runs ON trainings(owner_id,day DESC,id DESC)
  WHERE deleted_at IS NULL AND share_route AND import_vendor IS DISTINCT FROM 'strava';
CREATE TABLE club_run_photos (
  training_id text PRIMARY KEY REFERENCES trainings(id),
  jpeg bytea NOT NULL,
  content_hash text NOT NULL,
  changed_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE FUNCTION virgin42_clear_deleted_run_feed() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM club_run_photos WHERE training_id=NEW.id;
  DELETE FROM club_run_reactions WHERE training_id=NEW.id;
  RETURN NEW;
END;
$$;
CREATE TRIGGER clear_deleted_run_feed AFTER UPDATE OF deleted_at ON trainings
FOR EACH ROW WHEN (OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL)
EXECUTE FUNCTION virgin42_clear_deleted_run_feed();
