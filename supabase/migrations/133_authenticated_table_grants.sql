-- Supabase/PostgREST requires object privileges in addition to RLS.
-- RLS remains the tenant/security boundary; these grants only allow the
-- authenticated role to reach the policies for normal application tables.
DO $$
BEGIN
  EXECUTE 'GRANT USAGE ON SCHEMA public TO authenticated';
EXCEPTION WHEN OTHERS THEN
  NULL;
END
$$;

DO $$
DECLARE
  sequence_name TEXT;
BEGIN
  FOR sequence_name IN
    SELECT c.relname
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = 'public'
       AND c.relkind = 'S'
  LOOP
    BEGIN
      EXECUTE format(
        'GRANT USAGE, SELECT ON SEQUENCE public.%I TO authenticated',
        sequence_name
      );
    EXCEPTION WHEN insufficient_privilege THEN
      NULL;
    END;
  END LOOP;
END
$$;

DO $$
DECLARE
  table_name TEXT;
BEGIN
  FOR table_name IN
    SELECT c.relname
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = 'public'
       AND c.relkind IN ('r', 'p', 'v', 'm')
  LOOP
    BEGIN
      EXECUTE format(
        'GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.%I TO authenticated',
        table_name
      );
    EXCEPTION WHEN insufficient_privilege THEN
      -- A service-owned auxiliary object must not block the application schema.
      NULL;
    END;
  END LOOP;
END
$$;

-- Preserve the intentional hardening of server-only credential tables.
DO $$
BEGIN
  IF to_regclass('public.n8n_connections') IS NOT NULL THEN
    BEGIN
      EXECUTE 'REVOKE SELECT ON public.n8n_connections FROM authenticated';
    EXCEPTION WHEN OTHERS THEN
      NULL;
    END;
  END IF;
  IF to_regclass('public.n8n_workflows') IS NOT NULL THEN
    BEGIN
      EXECUTE 'REVOKE SELECT ON public.n8n_workflows FROM authenticated';
    EXCEPTION WHEN OTHERS THEN
      NULL;
    END;
  END IF;
  IF to_regclass('public.woodesk_engine_configs') IS NOT NULL THEN
    BEGIN
      EXECUTE 'REVOKE SELECT ON public.woodesk_engine_configs FROM authenticated';
    EXCEPTION WHEN OTHERS THEN
      NULL;
    END;
  END IF;
  IF to_regclass('public.woodesk_flow_bindings') IS NOT NULL THEN
    BEGIN
      EXECUTE 'REVOKE SELECT ON public.woodesk_flow_bindings FROM authenticated';
    EXCEPTION WHEN OTHERS THEN
      NULL;
    END;
  END IF;
  IF to_regclass('public.woodesk_engine_logs') IS NOT NULL THEN
    BEGIN
      EXECUTE 'REVOKE SELECT ON public.woodesk_engine_logs FROM authenticated';
    EXCEPTION WHEN OTHERS THEN
      NULL;
    END;
  END IF;
END
$$;
