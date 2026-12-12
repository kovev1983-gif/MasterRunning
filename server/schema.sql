CREATE TABLE accounts (
  id text PRIMARY KEY, login text NOT NULL, login_key text UNIQUE NOT NULL,
  email text NOT NULL, email_key text UNIQUE NOT NULL, password_hash text NOT NULL,
  name text NOT NULL, city text NOT NULL DEFAULT '', company text NOT NULL DEFAULT '',
  division text NOT NULL DEFAULT '', color text NOT NULL DEFAULT 'sage',
  theme text NOT NULL DEFAULT 'system' CHECK (theme IN ('light','dark','system')),
  chat_pattern boolean NOT NULL DEFAULT true, version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE sessions (
  token_hash text PRIMARY KEY, owner_id text NOT NULL REFERENCES accounts(id),
  expires_at timestamptz NOT NULL
);
CREATE INDEX sessions_owner ON sessions(owner_id);
CREATE INDEX sessions_expiry ON sessions(expires_at);
CREATE TABLE recoveries (
  token_hash text PRIMARY KEY, owner_id text UNIQUE NOT NULL REFERENCES accounts(id),
  expires_at timestamptz NOT NULL
);
CREATE TABLE trainings (
  id text PRIMARY KEY, owner_id text NOT NULL REFERENCES accounts(id), day date NOT NULL,
  distance_m integer NOT NULL CHECK(distance_m BETWEEN 1 AND 1000000),
  duration_sec integer CHECK(duration_sec BETWEEN 1 AND 172800), note text NOT NULL DEFAULT '',
  version integer NOT NULL DEFAULT 1, created_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);
CREATE INDEX training_calendar ON trainings(owner_id,day) WHERE deleted_at IS NULL;
CREATE TABLE goals (
  id text PRIMARY KEY, owner_id text NOT NULL REFERENCES accounts(id),
  metric text NOT NULL CHECK(metric IN ('distance','duration','runs')),
  period text NOT NULL CHECK(period IN ('week','month','year')),
  target bigint NOT NULL CHECK(target>0), version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX goals_owner ON goals(owner_id);
CREATE TABLE running_groups (
  id text PRIMARY KEY, name text NOT NULL, description text NOT NULL DEFAULT '',
  owner_id text NOT NULL REFERENCES accounts(id), invite_code text UNIQUE NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE memberships (
  group_id text NOT NULL REFERENCES running_groups(id), user_id text NOT NULL REFERENCES accounts(id),
  joined_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(group_id,user_id)
);
CREATE INDEX memberships_user ON memberships(user_id,group_id);
CREATE TABLE messages (
  id text PRIMARY KEY, group_id text NOT NULL REFERENCES running_groups(id),
  topic text NOT NULL CHECK(topic IN ('general','events','competition')),
  author_id text NOT NULL REFERENCES accounts(id), body text NOT NULL,
  recipient_id text REFERENCES accounts(id), sticker text, created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((recipient_id IS NULL) = (sticker IS NULL))
);
CREATE INDEX messages_topic ON messages(group_id,topic,created_at);
CREATE TABLE operations (
  owner_id text NOT NULL REFERENCES accounts(id), request_id text NOT NULL, payload_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(owner_id,request_id)
);
