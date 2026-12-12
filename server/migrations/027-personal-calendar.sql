CREATE TABLE IF NOT EXISTS personal_run_plans (
  id text PRIMARY KEY,
  owner_id text NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  day date NOT NULL,
  title text NOT NULL,
  start_clock text,
  distance_m integer CHECK (distance_m BETWEEN 1 AND 1000000),
  training_id text UNIQUE REFERENCES trainings(id) ON DELETE SET NULL,
  version integer NOT NULL DEFAULT 1
);
CREATE INDEX IF NOT EXISTS personal_run_plans_month ON personal_run_plans(owner_id,day);
ALTER TABLE calendar_participation ADD COLUMN IF NOT EXISTS personal_distance_m integer,
  ADD COLUMN IF NOT EXISTS participation_day date;

CREATE TABLE IF NOT EXISTS device_signins (
  request_hash text PRIMARY KEY, code_hash text UNIQUE NOT NULL,
  expected_owner text REFERENCES accounts(id) ON DELETE CASCADE,
  device text NOT NULL, expires_at timestamptz NOT NULL,
  approved_by text REFERENCES sessions(token_hash) ON DELETE CASCADE,
  allow_password boolean NOT NULL DEFAULT false
);
CREATE INDEX IF NOT EXISTS device_signins_expiry ON device_signins(expires_at);
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS password_grant_until timestamptz;
CREATE TABLE IF NOT EXISTS account_panel_owner (
  singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
  account_id text UNIQUE NOT NULL REFERENCES accounts(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS account_recovery_audit (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor_id text NOT NULL REFERENCES accounts(id), subject_id text NOT NULL REFERENCES accounts(id),
  requested_at timestamptz NOT NULL DEFAULT now()
);
