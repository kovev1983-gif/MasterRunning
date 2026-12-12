ALTER TABLE sync_links ADD COLUMN IF NOT EXISTS strava_athlete text;
ALTER TABLE sync_links ADD COLUMN IF NOT EXISTS strava_revision bigint NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS sync_strava_athlete ON sync_links(strava_athlete) WHERE provider='strava';
CREATE TABLE IF NOT EXISTS strava_push_apps (
  client_id text PRIMARY KEY,
  subscription_id text,
  check_after timestamptz NOT NULL DEFAULT '-infinity',
  read_after timestamptz NOT NULL DEFAULT '-infinity'
);
CREATE TABLE IF NOT EXISTS strava_push_receipts (
  delivery_hash text PRIMARY KEY, received_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS strava_push_receipt_age ON strava_push_receipts(received_at);
