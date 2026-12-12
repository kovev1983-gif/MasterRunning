ALTER TABLE event_members ADD COLUMN share_tracks boolean NOT NULL DEFAULT false;
CREATE INDEX event_track_lookup ON trainings(event_id,id) WHERE deleted_at IS NULL AND route IS NOT NULL;
