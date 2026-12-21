CREATE TABLE running_leagues (
  id text PRIMARY KEY,
  host_group_id text NOT NULL REFERENCES running_groups(id),
  author_id text NOT NULL REFERENCES accounts(id),
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  private boolean NOT NULL,
  invite_code text NOT NULL UNIQUE,
  aggregation text NOT NULL CHECK (aggregation IN ('sum','avg_participant')),
  division_count smallint NOT NULL CHECK (division_count BETWEEN 1 AND 3),
  start_month date NOT NULL CHECK (extract(day FROM start_month)=1),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE league_enrollments (
  league_id text NOT NULL REFERENCES running_leagues(id),
  group_id text NOT NULL REFERENCES running_groups(id),
  from_month date NOT NULL CHECK (extract(day FROM from_month)=1),
  until_month date CHECK (until_month IS NULL OR (extract(day FROM until_month)=1 AND until_month>from_month)),
  joined_day date NOT NULL,
  joined_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY(league_id,group_id,from_month)
);
CREATE UNIQUE INDEX league_current_enrollment ON league_enrollments(league_id,group_id) WHERE until_month IS NULL;
CREATE INDEX league_enrollment_by_group ON league_enrollments(group_id,league_id);

CREATE TABLE league_seasons (
  league_id text NOT NULL REFERENCES running_leagues(id),
  season_month date NOT NULL CHECK (extract(day FROM season_month)=1),
  start_day date NOT NULL,
  end_day date NOT NULL CHECK (end_day>=start_day),
  finalized_at timestamptz,
  PRIMARY KEY(league_id,season_month)
);
CREATE INDEX league_unfinished_season ON league_seasons(end_day) WHERE finalized_at IS NULL;
CREATE TABLE league_season_teams (
  league_id text NOT NULL,
  season_month date NOT NULL,
  group_id text NOT NULL REFERENCES running_groups(id),
  name text NOT NULL,
  division smallint NOT NULL CHECK(division BETWEEN 1 AND 3),
  member_ids text[] NOT NULL,
  score_from date NOT NULL,
  final_distance_m bigint,
  final_active integer,
  final_rank integer,
  PRIMARY KEY(league_id,season_month,group_id),
  FOREIGN KEY(league_id,season_month) REFERENCES league_seasons(league_id,season_month)
);

-- Keep membership boundaries for automatic rollover after downtime. Current
-- members retain their original join dates; future departures close the interval.
CREATE TABLE league_membership_history (
  group_id text NOT NULL REFERENCES running_groups(id) ON DELETE CASCADE,
  user_id text NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  joined_at timestamptz NOT NULL,
  left_at timestamptz,
  PRIMARY KEY(group_id,user_id,joined_at)
);
CREATE INDEX league_roster_cutoff ON league_membership_history(group_id,joined_at,left_at);
INSERT INTO league_membership_history(group_id,user_id,joined_at) SELECT group_id,user_id,joined_at FROM memberships;
CREATE FUNCTION virgin42_league_membership() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP='INSERT' THEN
    INSERT INTO league_membership_history(group_id,user_id,joined_at) VALUES(NEW.group_id,NEW.user_id,NEW.joined_at)
      ON CONFLICT(group_id,user_id,joined_at) DO UPDATE SET left_at=NULL;
    RETURN NEW;
  END IF;
  UPDATE league_membership_history SET left_at=clock_timestamp() WHERE group_id=OLD.group_id AND user_id=OLD.user_id AND joined_at=OLD.joined_at AND left_at IS NULL;
  RETURN OLD;
END;
$$;
CREATE TRIGGER league_membership_history_change AFTER INSERT OR DELETE ON memberships
FOR EACH ROW EXECUTE FUNCTION virgin42_league_membership();
