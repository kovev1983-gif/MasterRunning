ALTER TABLE private_service_runs ADD COLUMN training_id text REFERENCES trainings(id) ON DELETE SET NULL;
CREATE UNIQUE INDEX private_route_training ON private_service_runs(owner_id,training_id) WHERE training_id IS NOT NULL;
