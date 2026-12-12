ALTER TABLE trainings
  ADD COLUMN suunto_key text,
  ADD COLUMN suunto_fit_after timestamptz;

CREATE UNIQUE INDEX trainings_suunto_workout ON trainings(owner_id, suunto_key)
  WHERE suunto_key IS NOT NULL;

ALTER TABLE sync_links ADD COLUMN suunto_user_hash text;
CREATE INDEX sync_links_suunto_user ON sync_links(suunto_user_hash) WHERE suunto_user_hash IS NOT NULL;

CREATE TABLE suunto_notices (
  owner_id text NOT NULL,
  provider text NOT NULL DEFAULT 'suunto' CHECK (provider='suunto'),
  workout_key text NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now(),
  eligible_at timestamptz NOT NULL DEFAULT now(),
  handled boolean NOT NULL DEFAULT false,
  PRIMARY KEY(owner_id,workout_key),
  FOREIGN KEY(owner_id,provider) REFERENCES sync_links(owner_id,provider) ON DELETE CASCADE
);
