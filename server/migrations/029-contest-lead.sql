CREATE TABLE IF NOT EXISTS contest_lead_follows (
  competition_id text NOT NULL REFERENCES group_competitions(id) ON DELETE CASCADE,
  user_id text NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  was_leading boolean NOT NULL,
  PRIMARY KEY (competition_id,user_id)
);
