ALTER TABLE goals ADD COLUMN group_id text REFERENCES running_groups(id), ADD COLUMN company_name text NOT NULL DEFAULT '';
CREATE INDEX team_goals ON goals(group_id) WHERE group_id IS NOT NULL;
ALTER TABLE event_members ADD COLUMN remind_hours integer NOT NULL DEFAULT 2 CHECK(remind_hours IN (0,1,2,6,24)), ADD COLUMN muted boolean NOT NULL DEFAULT false;
CREATE UNIQUE INDEX event_alert_once ON notices(event_id,owner_id,kind) WHERE kind IN ('event.remind','event.start','event.finish');
ALTER TABLE sticker_library ADD COLUMN archived boolean NOT NULL DEFAULT false;
CREATE TABLE sticker_audit(id bigserial PRIMARY KEY,symbol text NOT NULL,actor_id text REFERENCES accounts(id),archived boolean NOT NULL,at timestamptz DEFAULT now());
