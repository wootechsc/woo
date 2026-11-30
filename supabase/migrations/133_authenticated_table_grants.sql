-- Supabase/PostgREST requires object privileges in addition to RLS.
-- RLS remains the tenant/security boundary; these grants only allow the
-- authenticated role to reach the policies for normal application tables.
GRANT USAGE ON SCHEMA public TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;

-- Preserve the intentional hardening of the n8n connection/workflow tables.
REVOKE SELECT ON public.n8n_connections, public.n8n_workflows FROM authenticated;
