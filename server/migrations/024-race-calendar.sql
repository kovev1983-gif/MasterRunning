ALTER TABLE external_races ADD COLUMN details jsonb;
INSERT INTO race_sources(id) VALUES('racelist'),('begoplan'),('begy') ON CONFLICT DO NOTHING;
UPDATE race_sources SET next_at='infinity',status='Архив источника' WHERE id IN ('runc','golden');
