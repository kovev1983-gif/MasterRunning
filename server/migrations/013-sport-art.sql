ALTER TABLE messages ADD COLUMN chat_sticker_id text;
ALTER TABLE group_competitions ADD COLUMN badge jsonb, ADD COLUMN badge_photo bytea;
ALTER TABLE accounts ADD COLUMN app_accent text NOT NULL DEFAULT 'brand', ADD COLUMN chat_motif text NOT NULL DEFAULT 'run', ADD COLUMN chat_tint text NOT NULL DEFAULT 'auto';
