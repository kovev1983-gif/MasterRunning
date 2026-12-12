ALTER TABLE run_events
  ADD COLUMN online_minutes integer CHECK (online_minutes BETWEEN 30 AND 2880),
  ALTER COLUMN lat DROP NOT NULL,
  ALTER COLUMN lon DROP NOT NULL,
  ADD CONSTRAINT run_event_start_place CHECK (
    (online_minutes IS NULL AND lat IS NOT NULL AND lon IS NOT NULL) OR
    (online_minutes IS NOT NULL AND lat IS NULL AND lon IS NULL)
  );

ALTER TABLE event_members
  ADD COLUMN race_started_at timestamptz,
  ADD COLUMN race_finished_at timestamptz,
  ADD COLUMN race_withdrawn boolean NOT NULL DEFAULT false,
  ADD COLUMN race_training_id text REFERENCES trainings(id),
  ADD CONSTRAINT race_finish_after_start CHECK (race_finished_at IS NULL OR
    (race_started_at IS NOT NULL AND race_finished_at > race_started_at AND NOT race_withdrawn)),
  ADD CONSTRAINT race_evidence_has_finish CHECK (race_training_id IS NULL OR race_finished_at IS NOT NULL);
