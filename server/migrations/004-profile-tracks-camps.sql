ALTER TABLE accounts ADD COLUMN gender text CHECK(gender IN ('female','male')),
  ADD COLUMN age smallint CHECK(age BETWEEN 1 AND 120),
  ADD COLUMN avatar text;
ALTER TABLE trainings ADD COLUMN route jsonb;
CREATE INDEX imported_start_distance ON trainings(owner_id,import_start,import_distance_m) WHERE import_start IS NOT NULL;
ALTER TABLE group_competitions ADD COLUMN target integer CHECK(target > 0),
  ADD COLUMN camp_count smallint CHECK(camp_count BETWEEN 2 AND 8),
  ADD COLUMN balance_by text CHECK(balance_by IN ('distance','runs','duration'));
CREATE INDEX score_history_owner_cutoff ON training_score_revisions(owner_id,changed_at,training_id);
