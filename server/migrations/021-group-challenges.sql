CREATE TABLE group_challenges(
 id text PRIMARY KEY,group_id text NOT NULL REFERENCES running_groups(id),author_id text NOT NULL REFERENCES accounts(id),
 title text NOT NULL,metric text NOT NULL CHECK(metric IN('distance','runs','duration')),target integer NOT NULL CHECK(target>0),
 badge text NOT NULL CHECK(badge IN('summit','bolt','medal','fire')),start_day date NOT NULL,end_day date NOT NULL CHECK(end_day>=start_day)
);
CREATE INDEX team_challenge_dates ON group_challenges(group_id,end_day DESC,id);
CREATE TABLE group_challenge_entries(challenge_id text NOT NULL REFERENCES group_challenges(id),user_id text NOT NULL REFERENCES accounts(id),
 joined_day date NOT NULL,PRIMARY KEY(challenge_id,user_id));

CREATE FUNCTION clear_departed_challenge_entries() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 DELETE FROM group_challenge_entries e USING group_challenges c WHERE e.challenge_id=c.id AND c.group_id=OLD.group_id AND e.user_id=OLD.user_id;
 RETURN OLD;
END; $$;
CREATE TRIGGER group_challenge_member_left AFTER DELETE ON memberships FOR EACH ROW EXECUTE FUNCTION clear_departed_challenge_entries();
