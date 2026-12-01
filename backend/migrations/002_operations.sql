CREATE TABLE customer_aliases(id text PRIMARY KEY,brewery_id text NOT NULL REFERENCES breweries(id),body jsonb NOT NULL,version bigint NOT NULL DEFAULT 1,created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE drivers(id text PRIMARY KEY,active boolean NOT NULL DEFAULT true,body jsonb NOT NULL,version bigint NOT NULL DEFAULT 1,created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE routes(id text PRIMARY KEY,driver_id text REFERENCES drivers(id),scheduled_date date NOT NULL,status text NOT NULL CHECK(status IN ('Draft','Ready','Dispatched','Completed')),body jsonb NOT NULL,version bigint NOT NULL DEFAULT 1,created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE route_stops(route_id text NOT NULL REFERENCES routes(id),job_id text NOT NULL REFERENCES jobs(id),id text NOT NULL,position integer NOT NULL,PRIMARY KEY(route_id,job_id),UNIQUE(route_id,position));
CREATE TABLE off_route(id text PRIMARY KEY,job_id text NOT NULL UNIQUE REFERENCES jobs(id),driver_id text NOT NULL REFERENCES drivers(id),scheduled_date date NOT NULL,body jsonb NOT NULL,version bigint NOT NULL DEFAULT 1,created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE active_assignments(job_id text PRIMARY KEY REFERENCES jobs(id),route_id text REFERENCES routes(id),driver_id text NOT NULL REFERENCES drivers(id),kind text NOT NULL CHECK(kind IN ('route','off-route','direct')));
CREATE TABLE operation_history(id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,entity_type text NOT NULL,entity_id text NOT NULL,action text NOT NULL,at timestamptz NOT NULL DEFAULT now(),before_value jsonb,after_value jsonb);
CREATE FUNCTION validate_active_assignment() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE j jobs%ROWTYPE; r routes%ROWTYPE;
BEGIN
 SELECT * INTO j FROM jobs WHERE id=NEW.job_id FOR UPDATE;
 IF j.status <> 'Assigned' THEN RAISE EXCEPTION 'Only assigned jobs can have active assignments'; END IF;
 IF NOT EXISTS(SELECT 1 FROM drivers WHERE id=NEW.driver_id AND active) THEN RAISE EXCEPTION 'Driver inactive or absent'; END IF;
 IF NEW.kind='route' THEN
 SELECT * INTO r FROM routes WHERE id=NEW.route_id;
 IF NOT FOUND OR r.status='Completed' OR r.driver_id<>NEW.driver_id OR r.scheduled_date<>j.scheduled_date OR NOT EXISTS(SELECT 1 FROM route_stops WHERE route_id=NEW.route_id AND job_id=NEW.job_id) THEN RAISE EXCEPTION 'Invalid route assignment'; END IF;
 ELSIF NEW.kind='off-route' AND (j.kind<>'Collection' OR NOT EXISTS(SELECT 1 FROM off_route WHERE job_id=NEW.job_id AND driver_id=NEW.driver_id AND scheduled_date=j.scheduled_date)) THEN RAISE EXCEPTION 'Invalid off-route assignment';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER check_active_assignment BEFORE INSERT OR UPDATE ON active_assignments FOR EACH ROW EXECUTE FUNCTION validate_active_assignment();
CREATE FUNCTION check_job_assignment_status() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.status IN ('Cancelled','Completed','Pending') AND EXISTS(SELECT 1 FROM active_assignments WHERE job_id=NEW.id) THEN RAISE EXCEPTION 'Ineligible job still actively assigned'; END IF;RETURN NEW;
END $$;
CREATE CONSTRAINT TRIGGER job_assignment_status AFTER UPDATE ON jobs DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION check_job_assignment_status();

