ALTER TABLE group_competitions ADD COLUMN profile_field text CHECK(profile_field IN ('region','division','gender','company'));
CREATE TABLE competition_profile_history (
  revision bigserial PRIMARY KEY, user_id text NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  changed_at timestamptz NOT NULL DEFAULT clock_timestamp(), region text NOT NULL, company text NOT NULL, division text NOT NULL, gender text
);
CREATE INDEX competition_profile_history_lookup ON competition_profile_history(user_id,changed_at DESC,revision DESC);
INSERT INTO competition_profile_history(user_id,region,company,division,gender) SELECT id,region,company,division,gender FROM accounts;
CREATE FUNCTION virgin42_record_competition_profile() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP='UPDATE' THEN
    IF (OLD.region,OLD.company,OLD.division,OLD.gender) IS NOT DISTINCT FROM (NEW.region,NEW.company,NEW.division,NEW.gender) THEN RETURN NEW; END IF;
  END IF;
  INSERT INTO competition_profile_history(user_id,region,company,division,gender) VALUES(NEW.id,NEW.region,NEW.company,NEW.division,NEW.gender);
  RETURN NEW;
END $$;
CREATE TRIGGER competition_profile_changes AFTER INSERT OR UPDATE OF region,company,division,gender ON accounts FOR EACH ROW EXECUTE FUNCTION virgin42_record_competition_profile();
CREATE FUNCTION virgin42_camp_label(f text, r text, c text, d text, g text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE f WHEN 'region' THEN nullif(trim(r),'') WHEN 'company' THEN nullif(trim(c),'')
    WHEN 'division' THEN CASE WHEN nullif(trim(d),'') IS NOT NULL THEN concat_ws(' · ',nullif(trim(c),''),trim(d)) END
    WHEN 'gender' THEN CASE g WHEN 'female' THEN 'Женщины' WHEN 'male' THEN 'Мужчины' END END
$$;
