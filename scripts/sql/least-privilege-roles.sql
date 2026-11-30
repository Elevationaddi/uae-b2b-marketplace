-- Phase 9A (SEC-08): least-privilege runtime role. NOT applied anywhere; run by the operator only
-- after written authorisation, on the target database, connected as the database owner (the role
-- that runs `prisma migrate deploy`). No password is stored here: set it afterwards with
-- `\password marketplace_app` in psql and put the resulting connection string straight into the
-- hosting dashboard (never in chat, email or git).
--
-- Result:
--   * the owner role keeps running migrations (GitHub "Staging database" workflow);
--   * the API and scheduler connect as marketplace_app, which can read and write rows but owns no
--     table, so it cannot ALTER tables, disable the append-only triggers, drop or truncate;
--   * marketplace_app cannot UPDATE or DELETE audit rows, audit checkpoints or verification history
--     even if a trigger were removed.
-- Whether the hosting provider's default user may CREATE ROLE must be checked on the real database
-- (Render documents additional database users; confirm on the plan in use).

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'marketplace_app') THEN
    CREATE ROLE marketplace_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT;
  END IF;
END $$;

DO $$
BEGIN
  EXECUTE format('GRANT CONNECT ON DATABASE %I TO marketplace_app', current_database());
END $$;
GRANT USAGE ON SCHEMA public TO marketplace_app;
REVOKE CREATE ON SCHEMA public FROM marketplace_app;

GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO marketplace_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO marketplace_app;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO marketplace_app;

-- Append-only history: insert and read only.
REVOKE UPDATE, DELETE, TRUNCATE ON audit_events, audit_checkpoints, verification_case_events
  FROM marketplace_app;
-- Prisma's migration bookkeeping belongs to the owner.
REVOKE INSERT, UPDATE, DELETE ON _prisma_migrations FROM marketplace_app;

-- Tables and sequences created by later migrations (run as the owner) get the same grants.
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO marketplace_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO marketplace_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO marketplace_app;
