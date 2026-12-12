ALTER TABLE group_competitions ADD COLUMN archived_at timestamptz;
CREATE TABLE competition_drafts (
    id text PRIMARY KEY, author_id text NOT NULL REFERENCES accounts(id),
    group_id text NOT NULL REFERENCES running_groups(id), form jsonb NOT NULL,
    version integer NOT NULL DEFAULT 1, updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX competition_drafts_owner ON competition_drafts(author_id,updated_at DESC);
CREATE INDEX contest_audit_page ON contest_audit(contest_id,id DESC);

CREATE INDEX map_trainings_period ON trainings(owner_id,day DESC,id DESC) WHERE deleted_at IS NULL;
