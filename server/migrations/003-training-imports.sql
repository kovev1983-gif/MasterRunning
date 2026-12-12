ALTER TABLE trainings
    ADD COLUMN import_vendor text,
    ADD COLUMN import_start bigint,
    ADD COLUMN import_distance_m integer,
    ADD CONSTRAINT training_import_identity CHECK (
        num_nonnulls(import_vendor, import_start, import_distance_m) IN (0, 3)
    ),
    ADD CONSTRAINT training_import_once UNIQUE (owner_id, import_vendor, import_start, import_distance_m);

ALTER TABLE operations ADD COLUMN result jsonb;
