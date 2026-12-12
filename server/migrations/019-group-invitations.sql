ALTER TABLE running_groups ADD COLUMN approve_join boolean NOT NULL DEFAULT false;
CREATE TABLE group_join_requests(
 id bigserial PRIMARY KEY, group_id text NOT NULL REFERENCES running_groups(id), user_id text NOT NULL REFERENCES accounts(id),
 state text NOT NULL DEFAULT 'pending' CHECK(state IN('pending','declined')), platform text NOT NULL, via text NOT NULL,
 requested_at timestamptz NOT NULL DEFAULT now(), decided_at timestamptz, UNIQUE(group_id,user_id)
);
CREATE INDEX group_join_pending ON group_join_requests(group_id,id) WHERE state='pending';
CREATE TABLE group_join_history(
 id bigserial PRIMARY KEY, group_id text NOT NULL REFERENCES running_groups(id), actor_id text REFERENCES accounts(id),
 subject_id text REFERENCES accounts(id), action text NOT NULL, via text NOT NULL, platform text NOT NULL,
 at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX group_join_history_recent ON group_join_history(group_id,id DESC);
