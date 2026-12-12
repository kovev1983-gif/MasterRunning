ALTER TABLE group_competitions ADD COLUMN shared_directory jsonb;
ALTER TABLE competing_groups ADD COLUMN shared_attr text REFERENCES group_attributes(id), ADD COLUMN shared_map jsonb;
ALTER TABLE competition_entries ADD COLUMN source_group text REFERENCES running_groups(id);
ALTER TABLE run_events ADD COLUMN score_directory jsonb, ADD COLUMN inter_score boolean NOT NULL DEFAULT false;
CREATE TABLE event_scoring_groups(event_id text NOT NULL REFERENCES run_events(id),group_id text NOT NULL REFERENCES running_groups(id),accepted_at timestamptz,
 local_attr text REFERENCES group_attributes(id),value_map jsonb,PRIMARY KEY(event_id,group_id));
CREATE INDEX event_scoring_members ON event_scoring_groups(group_id,event_id);
CREATE FUNCTION virgin42_directory_bucket(attr text,mapping jsonb,runner text,cutoff timestamptz,since timestamptz) RETURNS jsonb LANGUAGE sql STABLE AS $$
 SELECT mapping->chosen.value_id FROM LATERAL (
  SELECT value_id FROM group_attribute_choices h WHERE h.attribute_id=attr AND h.user_id=runner AND h.changed_at BETWEEN since AND cutoff ORDER BY h.changed_at DESC,h.change_id DESC LIMIT 1
 ) chosen JOIN LATERAL (
  SELECT archived,options FROM group_attribute_versions v WHERE v.attribute_id=attr AND v.changed_at<=cutoff ORDER BY v.version DESC LIMIT 1
 ) defs ON NOT defs.archived
 WHERE EXISTS(SELECT 1 FROM jsonb_array_elements(defs.options) o WHERE o->>'id'=chosen.value_id AND NOT (o->>'archived')::boolean);
$$;
