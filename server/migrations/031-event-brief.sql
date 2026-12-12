ALTER TABLE run_events
 ADD COLUMN description text NOT NULL DEFAULT '' CHECK (length(description)<=1500),
 ADD COLUMN planned_pace integer CHECK(planned_pace BETWEEN 1 AND 59999),
 ADD COLUMN brief_version integer NOT NULL DEFAULT 1;
