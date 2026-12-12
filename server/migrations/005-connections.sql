CREATE TABLE sync_links (
 owner_id text NOT NULL REFERENCES accounts(id),provider text NOT NULL,credentials text NOT NULL,
 updated_at timestamptz NOT NULL DEFAULT now(), last_pull timestamptz,
 auto_sync boolean NOT NULL DEFAULT false,next_sync timestamptz,last_success timestamptz,last_error text,
 PRIMARY KEY(owner_id,provider)
);
CREATE TABLE sync_pending (
 owner_id text NOT NULL REFERENCES accounts(id),provider text NOT NULL,
 state_hash text NOT NULL UNIQUE,session_hash text NOT NULL,browser_hash text,
 expires_at timestamptz NOT NULL,device text, next_poll timestamptz,
 PRIMARY KEY(owner_id,provider)
);
