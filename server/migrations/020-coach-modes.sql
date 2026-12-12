ALTER TABLE coach_chats ADD COLUMN mode text NOT NULL DEFAULT 'flash' CHECK(mode IN ('flash','pro'));
ALTER TABLE coach_chats ADD COLUMN deleted_at timestamptz;
ALTER TABLE coach_chats ADD COLUMN auto_title boolean NOT NULL DEFAULT false;
ALTER TABLE coach_messages ADD COLUMN model_id text;
ALTER TABLE coach_messages ADD COLUMN tokens integer;
ALTER TABLE coach_use ADD COLUMN model_id text;
CREATE INDEX coach_chat_bin ON coach_chats(owner_id,deleted_at) WHERE deleted_at IS NOT NULL;
