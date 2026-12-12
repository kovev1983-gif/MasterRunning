ALTER TABLE running_groups ADD COLUMN private boolean NOT NULL DEFAULT false;
ALTER TABLE group_competitions ADD COLUMN private boolean NOT NULL DEFAULT false, ADD COLUMN invite_code text NOT NULL DEFAULT (replace(gen_random_uuid()::text,'-','')||replace(gen_random_uuid()::text,'-','')) UNIQUE;
CREATE TABLE group_exclusions(group_id text REFERENCES running_groups(id) ON DELETE CASCADE,user_id text REFERENCES accounts(id) ON DELETE CASCADE,reason text NOT NULL DEFAULT '',created_at timestamptz DEFAULT now(),PRIMARY KEY(group_id,user_id));
CREATE TABLE contest_exclusions(contest_id text REFERENCES group_competitions(id) ON DELETE CASCADE,user_id text REFERENCES accounts(id) ON DELETE CASCADE,reason text NOT NULL DEFAULT '',created_at timestamptz DEFAULT now(),PRIMARY KEY(contest_id,user_id));
CREATE TABLE contest_access(contest_id text REFERENCES group_competitions(id) ON DELETE CASCADE,user_id text REFERENCES accounts(id) ON DELETE CASCADE,joined_at timestamptz NOT NULL DEFAULT clock_timestamp(),PRIMARY KEY(contest_id,user_id));
ALTER TABLE run_events ADD COLUMN invited_runner text REFERENCES accounts(id),ADD COLUMN reply text CHECK(reply IN('pending','accepted','declined'));
