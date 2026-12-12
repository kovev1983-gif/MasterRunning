ALTER TABLE memberships ADD COLUMN is_admin boolean NOT NULL DEFAULT false;
UPDATE memberships m SET is_admin = true FROM running_groups g
WHERE g.id = m.group_id AND g.owner_id = m.user_id;

CREATE TABLE group_attributes (
    id text PRIMARY KEY, group_id text NOT NULL REFERENCES running_groups(id),
    name text NOT NULL, name_key text NOT NULL, options jsonb NOT NULL,
    archived boolean NOT NULL DEFAULT false, version integer NOT NULL DEFAULT 1,
    UNIQUE(group_id, name_key)
);
CREATE TABLE group_attribute_versions (
    attribute_id text NOT NULL REFERENCES group_attributes(id), version integer NOT NULL,
    actor_id text NOT NULL REFERENCES accounts(id), options jsonb NOT NULL, name text NOT NULL,
    archived boolean NOT NULL, changed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    PRIMARY KEY(attribute_id,version)
);
CREATE INDEX attribute_version_cutoff ON group_attribute_versions(attribute_id,changed_at DESC,version DESC);
CREATE TABLE group_attribute_choices (
    change_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    attribute_id text NOT NULL REFERENCES group_attributes(id), user_id text NOT NULL REFERENCES accounts(id),
    value_id text, changed_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX attribute_choice_cutoff ON group_attribute_choices(attribute_id,user_id,changed_at DESC,change_id DESC);

CREATE TABLE group_competitions (
    id text PRIMARY KEY, group_id text NOT NULL REFERENCES running_groups(id),
    author_id text NOT NULL REFERENCES accounts(id), title text NOT NULL,
    metric text NOT NULL CHECK(metric IN ('distance','duration','pace','runs')),
    aggregation text NOT NULL CHECK(aggregation IN ('sum','avg_participant','avg_active')),
    attribute_id text REFERENCES group_attributes(id),
    start_day date NOT NULL, end_day date NOT NULL CHECK(end_day >= start_day),
    roster_at timestamptz NOT NULL, selected_ids text[],
    final_rows jsonb, finalized_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX competitions_by_group ON group_competitions(group_id,start_day);
CREATE INDEX unfinished_competitions ON group_competitions(end_day) WHERE final_rows IS NULL;
CREATE TABLE training_score_revisions (
    training_id text NOT NULL REFERENCES trainings(id), version integer NOT NULL,
    owner_id text NOT NULL REFERENCES accounts(id), day date NOT NULL, distance_m integer NOT NULL,
    duration_sec integer, removed boolean NOT NULL, changed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    PRIMARY KEY(training_id,version)
);
CREATE INDEX score_revision_cutoff ON training_score_revisions(owner_id,training_id,changed_at DESC,version DESC);
INSERT INTO training_score_revisions(training_id,version,owner_id,day,distance_m,duration_sec,removed)
SELECT id,version,owner_id,day,distance_m,duration_sec,deleted_at IS NOT NULL FROM trainings;
CREATE FUNCTION virgin42_record_score_revision() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    INSERT INTO training_score_revisions(training_id,version,owner_id,day,distance_m,duration_sec,removed)
    VALUES(NEW.id,NEW.version,NEW.owner_id,NEW.day,NEW.distance_m,NEW.duration_sec,NEW.deleted_at IS NOT NULL);
    RETURN NEW;
END;
$$;
CREATE TRIGGER record_score_revision AFTER INSERT OR UPDATE OF day,distance_m,duration_sec,deleted_at
ON trainings FOR EACH ROW EXECUTE FUNCTION virgin42_record_score_revision();
