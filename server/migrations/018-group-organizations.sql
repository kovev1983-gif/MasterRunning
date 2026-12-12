CREATE TABLE org_companies (
 id text PRIMARY KEY, group_id text REFERENCES running_groups(id),
 name text NOT NULL, name_key text NOT NULL
);
CREATE UNIQUE INDEX org_company_scope_key ON org_companies(coalesce(group_id,''),name_key);
ALTER TABLE org_directory ADD COLUMN company_id text REFERENCES org_companies(id);
CREATE FUNCTION virgin42_directory_company() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE k text; cid text;
BEGIN
 NEW.company := trim(regexp_replace(NEW.company,'[[:space:]]+',' ','g'));
 k:=lower(NEW.company);cid:=md5(coalesce(NEW.group_id,'')||':'||k);
 INSERT INTO org_companies(id,group_id,name,name_key) VALUES(cid,NEW.group_id,NEW.company,k) ON CONFLICT(id) DO NOTHING;
 SELECT name INTO NEW.company FROM org_companies WHERE id=cid;
 NEW.company_id:=cid;
 RETURN NEW;
END; $$;
CREATE TRIGGER org_directory_company BEFORE INSERT OR UPDATE OF group_id,company,company_id ON org_directory FOR EACH ROW EXECUTE FUNCTION virgin42_directory_company();
UPDATE org_directory SET company=company;
ALTER TABLE org_directory ALTER COLUMN company_id SET NOT NULL;
CREATE TABLE group_organization_choices (
 revision bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,group_id text NOT NULL REFERENCES running_groups(id),user_id text NOT NULL REFERENCES accounts(id),
 company_id text REFERENCES org_companies(id),division_id text REFERENCES org_directory(id),company_name text,division_name text,
 changed_at timestamptz NOT NULL DEFAULT clock_timestamp(),CHECK(division_id IS NULL OR company_id IS NOT NULL)
);
CREATE INDEX group_org_choice_cutoff ON group_organization_choices(group_id,user_id,changed_at DESC,revision DESC);
ALTER TABLE group_competitions ADD COLUMN directory_company_id text REFERENCES org_companies(id), ADD COLUMN directory_company_name text;
