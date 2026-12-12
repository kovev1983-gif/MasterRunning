CREATE TABLE race_sources(id text PRIMARY KEY,last_attempt timestamptz,last_success timestamptz,next_at timestamptz NOT NULL DEFAULT now(),status text);
INSERT INTO race_sources(id) VALUES('golden'),('runc');
CREATE TABLE external_races(id text PRIMARY KEY,source text REFERENCES race_sources(id),title text NOT NULL,city text NOT NULL,day date NOT NULL,url text NOT NULL,international boolean NOT NULL DEFAULT false,updated_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX race_date ON external_races(day,city);
CREATE TABLE race_audit(id bigserial PRIMARY KEY,source text NOT NULL,at timestamptz NOT NULL DEFAULT now(),changes integer NOT NULL,status text NOT NULL);
CREATE TABLE coach_chats(id text PRIMARY KEY,owner_id text NOT NULL REFERENCES accounts(id),title text NOT NULL,context_enabled boolean NOT NULL DEFAULT false,created_at timestamptz DEFAULT now());
CREATE INDEX coach_owner ON coach_chats(owner_id,created_at);
CREATE TABLE coach_messages(id bigserial PRIMARY KEY,chat_id text NOT NULL REFERENCES coach_chats(id) ON DELETE CASCADE,role text NOT NULL CHECK(role IN('user','assistant')),body text NOT NULL,created_at timestamptz DEFAULT now());
CREATE TABLE coach_use(id bigserial PRIMARY KEY,owner_id text NOT NULL REFERENCES accounts(id),created_at timestamptz NOT NULL DEFAULT now(),in_tokens integer NOT NULL DEFAULT 0,out_tokens integer NOT NULL DEFAULT 0,status text NOT NULL,prompt_rev integer NOT NULL DEFAULT 1,latency_ms integer,reserved integer NOT NULL DEFAULT 0,category text NOT NULL DEFAULT 'general');
CREATE INDEX coach_meter ON coach_use(owner_id,created_at);
ALTER TABLE accounts ADD COLUMN region text NOT NULL DEFAULT '';
CREATE TABLE org_directory(id text PRIMARY KEY,group_id text REFERENCES running_groups(id),company text NOT NULL,division text NOT NULL DEFAULT '',state text NOT NULL CHECK(state IN('local','pending','global','rejected')),version integer NOT NULL DEFAULT 1,actor_id text NOT NULL REFERENCES accounts(id));
CREATE UNIQUE INDEX org_directory_unique ON org_directory(COALESCE(group_id,''),lower(company),lower(division));
CREATE TABLE directory_audit(id bigserial PRIMARY KEY,entry_id text NOT NULL,actor_id text NOT NULL,state text NOT NULL,at timestamptz NOT NULL DEFAULT now());

CREATE UNIQUE INDEX notice_event_invited_once ON notices(owner_id,event_id) WHERE kind='event';
