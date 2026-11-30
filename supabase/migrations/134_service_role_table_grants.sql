-- The server-side service role still needs object privileges; its bypass of
-- RLS does not grant SELECT/INSERT/UPDATE/DELETE on tables automatically.
GRANT USAGE ON SCHEMA public TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO service_role;
GRANT USAGE, SELECT, UPDATE ON ALL SEQUENCES IN SCHEMA public TO service_role;
