CREATE TABLE push_config(singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),public_key text NOT NULL,private_key text NOT NULL);
CREATE TABLE push_devices(id text PRIMARY KEY,owner_id text NOT NULL REFERENCES accounts(id),endpoint text NOT NULL,auth text NOT NULL,p256dh text NOT NULL,created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE push_delivery(notice_id bigint REFERENCES notices(id),device_id text REFERENCES push_devices(id) ON DELETE CASCADE,attempts integer NOT NULL DEFAULT 0,next_at timestamptz DEFAULT now(),sent_at timestamptz,PRIMARY KEY(notice_id,device_id));
CREATE FUNCTION v42_enqueue_notice() RETURNS trigger LANGUAGE plpgsql AS $$BEGIN INSERT INTO push_delivery(notice_id,device_id) SELECT NEW.id,id FROM push_devices WHERE owner_id=NEW.owner_id; RETURN NEW;END$$;
CREATE TRIGGER v42_push_notice AFTER INSERT ON notices FOR EACH ROW EXECUTE FUNCTION v42_enqueue_notice();
