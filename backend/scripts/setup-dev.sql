-- Run with psql as the PostgreSQL administrator. No password is stored here.
-- Do not run with --single-transaction: CREATE DATABASE requires autocommit.
\set ON_ERROR_STOP on
SELECT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'wds_dev') AS wds_role_exists \gset
\if :wds_role_exists
  \echo wds_dev already exists; its password and privileges will not be changed.
\else
  CREATE ROLE wds_dev WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
  \echo Choose the application password locally at the following two prompts.
  \password wds_dev
\endif
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'wds_dev'
    AND (rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls OR NOT rolcanlogin)) THEN
    RAISE EXCEPTION 'Existing wds_dev does not have the expected ordinary application-role privileges. Stop and review it.';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_database WHERE datname IN ('wds_operations_dev', 'wds_operations_test')
    AND pg_get_userbyid(datdba) <> 'wds_dev') THEN
    RAISE EXCEPTION 'An existing WDS database has a different owner. Stop and review it; nothing will be overwritten.';
  END IF;
END $$;
SELECT 'CREATE DATABASE wds_operations_dev OWNER wds_dev'
WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = 'wds_operations_dev') \gexec
SELECT 'CREATE DATABASE wds_operations_test OWNER wds_dev'
WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = 'wds_operations_test') \gexec
SELECT rolname, rolsuper, rolcreatedb, rolcreaterole FROM pg_roles WHERE rolname = 'wds_dev';
SELECT datname, pg_get_userbyid(datdba) AS owner FROM pg_database
WHERE datname IN ('wds_operations_dev', 'wds_operations_test') ORDER BY datname;
\echo WDS database setup finished. No application migrations or seed records were applied.
