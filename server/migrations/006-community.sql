CREATE TABLE run_events (
 id text PRIMARY KEY, group_id text REFERENCES running_groups(id), author_id text NOT NULL REFERENCES accounts(id),
 title text NOT NULL, day date NOT NULL, start_clock text NOT NULL, location text NOT NULL,
 lat double precision NOT NULL CHECK(lat BETWEEN -85 AND 85), lon double precision NOT NULL CHECK(lon BETWEEN -180 AND 180),
 distance_m integer NOT NULL CHECK(distance_m BETWEEN 1 AND 1000000), invite_code text UNIQUE NOT NULL,
 finished_at timestamptz, published_at timestamptz, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE event_members (event_id text REFERENCES run_events(id),user_id text REFERENCES accounts(id),joined_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(event_id,user_id));
CREATE INDEX events_day ON run_events(day DESC);
ALTER TABLE trainings ADD COLUMN event_id text REFERENCES run_events(id);
ALTER TABLE trainings ADD COLUMN start_point jsonb;
ALTER TABLE trainings ADD COLUMN share_route boolean NOT NULL DEFAULT false;
CREATE INDEX training_event ON trainings(event_id) WHERE event_id IS NOT NULL AND deleted_at IS NULL;
CREATE TABLE private_service_runs (
 owner_id text NOT NULL, provider text NOT NULL,source_id text NOT NULL,started bigint NOT NULL,distance_m integer NOT NULL,duration_sec integer,route jsonb,
 fetched_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(owner_id,provider,source_id),
 FOREIGN KEY(owner_id,provider) REFERENCES sync_links(owner_id,provider) ON DELETE CASCADE
);
ALTER TABLE group_competitions ADD COLUMN inter_group boolean NOT NULL DEFAULT false;
CREATE TABLE competing_groups(competition_id text REFERENCES group_competitions(id),group_id text REFERENCES running_groups(id),accepted_at timestamptz, PRIMARY KEY(competition_id,group_id));
CREATE TABLE competition_entries(competition_id text REFERENCES group_competitions(id),user_id text REFERENCES accounts(id),bucket_id text NOT NULL,bucket_name text NOT NULL,score_from date NOT NULL,PRIMARY KEY(competition_id,user_id));
