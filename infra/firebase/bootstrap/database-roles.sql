\set ON_ERROR_STOP on
\getenv expected_host EXPECTED_CLOUD_SQL_PRIVATE_HOST

\if :{?expected_host}
  SELECT
    :'HOST' = :'expected_host'
    AND :'HOST' ~ '^[0-9]{1,3}(\.[0-9]{1,3}){3}$'
    AND :'HOST' !~ '^127\.'
    AND current_database() = 'ev_agent'
    AND session_user = 'ev_agent_bootstrap'
    AND current_user = session_user
    AS correct_target
  \gset
\else
  \set correct_target false
\endif

\if :correct_target
\else
  \warn Refusing role bootstrap. Check the reviewed Cloud SQL private host, database, and bootstrap login.
  SELECT 1 / 0;
\endif

BEGIN;
SELECT pg_advisory_xact_lock(hashtext('ev_agent/database-roles'));

DO $roles$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ev_agent_bootstrap') THEN
    CREATE ROLE ev_agent_bootstrap LOGIN NOINHERIT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ev_agent_migrator') THEN
    CREATE ROLE ev_agent_migrator LOGIN NOINHERIT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ev_agent_app') THEN
    CREATE ROLE ev_agent_app LOGIN NOINHERIT;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_roles AS login
    WHERE login.rolname IN ('ev_agent_bootstrap', 'ev_agent_migrator', 'ev_agent_app')
      AND (
        login.rolsuper OR login.rolcreatedb OR login.rolcreaterole
        OR login.rolreplication OR login.rolbypassrls OR NOT login.rolcanlogin
        OR EXISTS (SELECT 1 FROM pg_auth_members WHERE member = login.oid)
      )
  ) THEN
    RAISE EXCEPTION 'An existing bootstrap, app, or migration role has unexpected attributes or memberships';
  END IF;
END
$roles$;

REVOKE ALL ON DATABASE ev_agent FROM PUBLIC;
REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT CONNECT ON DATABASE ev_agent TO ev_agent_migrator, ev_agent_app;
GRANT USAGE, CREATE ON SCHEMA public TO ev_agent_migrator;
GRANT USAGE ON SCHEMA public TO ev_agent_app;

GRANT ev_agent_migrator TO ev_agent_bootstrap WITH SET TRUE;
SET LOCAL ROLE ev_agent_migrator;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ev_agent_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO ev_agent_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO ev_agent_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO ev_agent_app;
RESET ROLE;

DO $privileges$
BEGIN
  IF has_schema_privilege('ev_agent_app', 'public', 'CREATE')
    OR has_database_privilege('ev_agent_app', 'ev_agent', 'CREATE')
    OR has_database_privilege('ev_agent_app', 'ev_agent', 'TEMP')
  THEN
    RAISE EXCEPTION 'The app role has unexpected database or schema privileges';
  END IF;
END
$privileges$;

\if :{?set_passwords}
  \if :set_passwords
    SET LOCAL password_encryption = 'scram-sha-256';
    \password ev_agent_migrator
    \password ev_agent_app
  \endif
\endif

COMMIT;
