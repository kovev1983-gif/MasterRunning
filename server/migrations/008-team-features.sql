CREATE TABLE group_topics (
 group_id text REFERENCES running_groups(id), topic_key text NOT NULL, name text NOT NULL, description text NOT NULL DEFAULT '',
 pinned boolean NOT NULL DEFAULT false,archived boolean NOT NULL DEFAULT false, PRIMARY KEY(group_id,topic_key)
);
CREATE UNIQUE INDEX topic_names ON group_topics(group_id,lower(name));
CREATE FUNCTION v42_topics(g text) RETURNS void LANGUAGE sql AS $$
 INSERT INTO group_topics(group_id,topic_key,name,pinned) VALUES(g,'general','Общий',true),(g,'events','Наши забеги',false),(g,'competition','Соревнования',false) ON CONFLICT DO NOTHING;
$$;
SELECT v42_topics(id) FROM running_groups;
CREATE FUNCTION v42_new_group_topics() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN PERFORM v42_topics(NEW.id); RETURN NEW; END $$;
CREATE TRIGGER v42_group_topic_seed AFTER INSERT ON running_groups FOR EACH ROW EXECUTE FUNCTION v42_new_group_topics();
ALTER TABLE messages ADD COLUMN channel text, ADD COLUMN photo text, ADD COLUMN geo jsonb;
CREATE TABLE topic_reads(group_id text,topic_key text,user_id text REFERENCES accounts(id),read_at timestamptz NOT NULL,PRIMARY KEY(group_id,topic_key,user_id),FOREIGN KEY(group_id,topic_key) REFERENCES group_topics(group_id,topic_key));
ALTER TABLE accounts ADD COLUMN is_app_admin boolean NOT NULL DEFAULT false;
CREATE TABLE reward_rules(id serial PRIMARY KEY,points integer NOT NULL CHECK(points>0),step integer NOT NULL CHECK(step>0),gift_limit integer NOT NULL CHECK(gift_limit BETWEEN 1 AND 100),created_at timestamptz DEFAULT now(),actor_id text REFERENCES accounts(id));
INSERT INTO reward_rules(points,step,gift_limit) VALUES(100,500,5);
CREATE TABLE xp_ledger(training_id text PRIMARY KEY REFERENCES trainings(id),owner_id text NOT NULL REFERENCES accounts(id),rule_id integer NOT NULL REFERENCES reward_rules(id),points integer NOT NULL,awarded_at timestamptz NOT NULL);
CREATE INDEX xp_by_owner ON xp_ledger(owner_id);
INSERT INTO xp_ledger(training_id,owner_id,rule_id,points,awarded_at) SELECT id,owner_id,1,100,created_at FROM trainings;
CREATE TABLE runner_levels(owner_id text PRIMARY KEY REFERENCES accounts(id),xp bigint NOT NULL,level integer NOT NULL,base_xp bigint NOT NULL,next_xp bigint NOT NULL);
INSERT INTO runner_levels SELECT owner_id,sum(points),least(99,1+(sum(points)/500)::integer),least(98,(sum(points)/500)::integer)*500,least(99,1+(sum(points)/500)::integer)*500 FROM xp_ledger GROUP BY owner_id;
CREATE TABLE notices(id bigserial PRIMARY KEY,owner_id text NOT NULL REFERENCES accounts(id),kind text NOT NULL,title text NOT NULL,body text NOT NULL,group_id text,event_id text,created_at timestamptz NOT NULL DEFAULT now(),read_at timestamptz);
CREATE INDEX notice_owner_time ON notices(owner_id,created_at DESC);
CREATE FUNCTION v42_award_run() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE r reward_rules%ROWTYPE; l runner_levels%ROWTYPE; old_level integer;
BEGIN
 SELECT * INTO r FROM reward_rules ORDER BY id DESC LIMIT 1;
 INSERT INTO xp_ledger VALUES(NEW.id,NEW.owner_id,r.id,r.points,clock_timestamp()) ON CONFLICT DO NOTHING;
 IF NOT FOUND THEN RETURN NEW; END IF;
 INSERT INTO runner_levels VALUES(NEW.owner_id,0,1,0,r.step) ON CONFLICT DO NOTHING;
 SELECT * INTO l FROM runner_levels WHERE owner_id=NEW.owner_id FOR UPDATE;
 old_level=l.level; l.xp=l.xp+r.points;
 WHILE l.xp>=l.next_xp AND l.level<99 LOOP l.level=l.level+1; l.base_xp=l.next_xp;l.next_xp=l.next_xp+r.step;END LOOP;
 UPDATE runner_levels SET xp=l.xp,level=l.level,base_xp=l.base_xp,next_xp=l.next_xp WHERE owner_id=NEW.owner_id;
 IF old_level<l.level THEN INSERT INTO notices(owner_id,kind,title,body) VALUES(NEW.owner_id,'level','Новый уровень',l.level::text||' уровень');END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER v42_training_xp AFTER INSERT ON trainings FOR EACH ROW EXECUTE FUNCTION v42_award_run();
CREATE TABLE sticker_library(symbol text PRIMARY KEY,name text NOT NULL);
INSERT INTO sticker_library VALUES('🏆','Кубок'),('🔥','В огне'),('🌟','Звезда'),('👟','Вперёд');
CREATE TABLE topic_audit(id bigserial PRIMARY KEY,group_id text NOT NULL,topic_key text NOT NULL,actor_id text NOT NULL,details jsonb NOT NULL,created_at timestamptz NOT NULL DEFAULT now());
