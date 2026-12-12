ALTER TABLE run_events ADD COLUMN event_zone text NOT NULL DEFAULT 'Europe/Moscow';
ALTER TABLE group_competitions DROP CONSTRAINT group_competitions_metric_check;
ALTER TABLE group_competitions ADD CONSTRAINT group_competitions_metric_check
  CHECK (metric IN ('distance','duration','runs','pace','participation'));
ALTER TABLE group_competitions ADD COLUMN participation_roster jsonb;
CREATE INDEX pending_participation_starts ON group_competitions(start_day)
  WHERE metric='participation' AND participation_roster IS NULL;
