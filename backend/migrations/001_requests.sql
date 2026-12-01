CREATE TABLE schema_migrations(version integer PRIMARY KEY, checksum text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE workspace_revision(id integer PRIMARY KEY CHECK(id=1), revision bigint NOT NULL DEFAULT 0);
INSERT INTO workspace_revision(id) VALUES(1);
CREATE TABLE commands(id text PRIMARY KEY, payload_hash text NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE breweries(id text PRIMARY KEY, body jsonb NOT NULL, version bigint NOT NULL DEFAULT 1, created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE products(id text PRIMARY KEY, brewery_id text NOT NULL REFERENCES breweries(id), body jsonb NOT NULL, version bigint NOT NULL DEFAULT 1, created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE packaging_options(product_id text NOT NULL REFERENCES products(id), id text NOT NULL, body jsonb NOT NULL, PRIMARY KEY(product_id,id));
CREATE TABLE requests(id text PRIMARY KEY, brewery_id text NOT NULL REFERENCES breweries(id), scheduled_date date NOT NULL, kind text NOT NULL CHECK(kind IN ('Delivery','Collection')), status text NOT NULL CHECK(status IN ('New','Changes requested','Accepted','Rejected')), body jsonb NOT NULL, version bigint NOT NULL DEFAULT 1, created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE request_lines(request_id text NOT NULL REFERENCES requests(id), id text NOT NULL, position integer NOT NULL, quantity integer NOT NULL CHECK(quantity BETWEEN 1 AND 100000),body jsonb NOT NULL,PRIMARY KEY(request_id,id),UNIQUE(request_id,position));
CREATE TABLE request_history(request_id text NOT NULL REFERENCES requests(id), position integer NOT NULL, status text NOT NULL, at timestamptz NOT NULL, body jsonb NOT NULL,PRIMARY KEY(request_id,position));
CREATE TABLE jobs(id text PRIMARY KEY,request_id text UNIQUE REFERENCES requests(id),brewery_id text NOT NULL REFERENCES breweries(id),scheduled_date date NOT NULL,postcode text NOT NULL,district text NOT NULL,kind text NOT NULL CHECK(kind IN ('Delivery','Collection')),status text NOT NULL CHECK(status IN ('Pending','Assigned','Completed','Cancelled')),charge_pence bigint CHECK(charge_pence BETWEEN 0 AND 100000000),body jsonb NOT NULL,version bigint NOT NULL DEFAULT 1,created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE job_lines(job_id text NOT NULL REFERENCES jobs(id),id text NOT NULL,position integer NOT NULL,quantity integer NOT NULL CHECK(quantity BETWEEN 1 AND 100000),body jsonb NOT NULL,PRIMARY KEY(job_id,id),UNIQUE(job_id,position));
CREATE INDEX request_inbox ON requests(status,scheduled_date);
CREATE INDEX jobs_calendar ON jobs(scheduled_date,district,status);

