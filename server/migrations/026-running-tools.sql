CREATE TABLE IF NOT EXISTS planned_routes(id text PRIMARY KEY, owner_id text NOT NULL REFERENCES accounts(id), name text NOT NULL, stops jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS planned_routes_owner ON planned_routes(owner_id,created_at DESC);
CREATE TABLE IF NOT EXISTS running_plans(owner_id text PRIMARY KEY REFERENCES accounts(id), template text NOT NULL, start_day date NOT NULL, done jsonb NOT NULL DEFAULT '[]', version integer NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS club_segments(id text PRIMARY KEY, group_id text NOT NULL REFERENCES running_groups(id), author_id text NOT NULL REFERENCES accounts(id), name text NOT NULL, path jsonb NOT NULL, distance_m integer NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS club_segments_group ON club_segments(group_id,created_at DESC);
CREATE TABLE IF NOT EXISTS segment_efforts(segment_id text NOT NULL REFERENCES club_segments(id) ON DELETE CASCADE, training_id text NOT NULL REFERENCES trainings(id) ON DELETE CASCADE, runner_id text NOT NULL REFERENCES accounts(id), seconds integer NOT NULL CHECK(seconds>0), PRIMARY KEY(segment_id,training_id));
CREATE INDEX IF NOT EXISTS segment_efforts_ranking ON segment_efforts(segment_id,runner_id,seconds);
CREATE TABLE IF NOT EXISTS live_beacons(owner_id text PRIMARY KEY REFERENCES accounts(id), id text UNIQUE NOT NULL, token_hash text UNIQUE NOT NULL, lat double precision NOT NULL, lon double precision NOT NULL, accuracy double precision NOT NULL, seen_at timestamptz NOT NULL, expires_at timestamptz NOT NULL);
ALTER TABLE group_attributes ADD COLUMN IF NOT EXISTS moderation_blocked boolean NOT NULL DEFAULT false, ADD COLUMN IF NOT EXISTS archived_before_block boolean NOT NULL DEFAULT false;
CREATE TABLE IF NOT EXISTS attribute_moderation_log(id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, attr_id text NOT NULL REFERENCES group_attributes(id), actor_id text NOT NULL REFERENCES accounts(id), blocked boolean NOT NULL, reason text NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS calendar_participation(owner_id text NOT NULL REFERENCES accounts(id),race_id text NOT NULL REFERENCES external_races(id),aliases jsonb NOT NULL,PRIMARY KEY(owner_id,race_id));

ALTER TABLE trainings ADD COLUMN IF NOT EXISTS coros_label text, ADD COLUMN IF NOT EXISTS coros_fit boolean NOT NULL DEFAULT false;
CREATE UNIQUE INDEX IF NOT EXISTS training_coros_activity ON trainings(owner_id,coros_label) WHERE coros_label IS NOT NULL;
