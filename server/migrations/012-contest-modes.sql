ALTER TABLE group_competitions ADD COLUMN challenge_mode text NOT NULL DEFAULT 'classic' CHECK(challenge_mode IN('classic','shared','first')), ADD COLUMN join_only boolean NOT NULL DEFAULT false, ADD COLUMN mid_exit boolean NOT NULL DEFAULT false, ADD COLUMN cancelled boolean NOT NULL DEFAULT false, ADD COLUMN challenge_result jsonb;
ALTER TABLE competing_groups ADD COLUMN attribute_id text REFERENCES group_attributes(id),ADD COLUMN value_id text,ADD COLUMN declined_at timestamptz;
CREATE TABLE contest_audit(id bigserial PRIMARY KEY,contest_id text REFERENCES group_competitions(id),group_id text REFERENCES running_groups(id),actor_id text REFERENCES accounts(id),action text NOT NULL,at timestamptz DEFAULT now());

CREATE TABLE android_alert_devices(session_id text PRIMARY KEY REFERENCES sessions(token_hash) ON DELETE CASCADE,token_hash text UNIQUE NOT NULL);

ALTER TABLE accounts ADD COLUMN chat_color text NOT NULL DEFAULT 'green', ADD COLUMN chat_opacity integer NOT NULL DEFAULT 12;
ALTER TABLE org_directory ADD COLUMN archived boolean NOT NULL DEFAULT false, ADD COLUMN merged_into text REFERENCES org_directory(id);

CREATE TABLE contest_signals(contest_id text REFERENCES group_competitions(id),kind text NOT NULL,at timestamptz DEFAULT now(),PRIMARY KEY(contest_id,kind));
