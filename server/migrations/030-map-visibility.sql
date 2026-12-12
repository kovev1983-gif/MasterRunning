-- Historical choices stay intact. Older private tracks never become public on upgrade.
ALTER TABLE accounts ADD COLUMN hide_map_runs boolean NOT NULL DEFAULT false;
ALTER TABLE trainings ADD COLUMN public_route boolean NOT NULL DEFAULT false;
ALTER TABLE trainings ALTER COLUMN share_route SET DEFAULT true;
ALTER TABLE trainings ALTER COLUMN public_route SET DEFAULT true;
ALTER TABLE run_events ADD COLUMN audience text CHECK (audience IN ('group','all'));
CREATE INDEX trainings_public_map_day ON trainings(day DESC,id DESC)
  WHERE deleted_at IS NULL AND share_route AND public_route AND import_vendor IS DISTINCT FROM 'strava';
