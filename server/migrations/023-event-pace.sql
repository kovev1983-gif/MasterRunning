ALTER TABLE event_members ADD COLUMN pace_seconds integer CHECK (pace_seconds BETWEEN 1 AND 172800);
