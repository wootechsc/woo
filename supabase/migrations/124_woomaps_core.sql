-- WooMaps core: projects, pages, campaigns and idempotent public lead capture.
-- Additive and safe to re-run. Publishing integrations are intentionally deferred.
CREATE TABLE IF NOT EXISTS public.woomaps_projects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  name text NOT NULL,
  product text NOT NULL DEFAULT 'woopages' CHECK (product IN ('woopages','woosites')),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published','archived')),
  slug text NOT NULL,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(account_id, slug)
);

CREATE TABLE IF NOT EXISTS public.woomaps_pages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.woomaps_projects(id) ON DELETE CASCADE,
  account_id uuid NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  title text NOT NULL,
  slug text NOT NULL,
  description text,
  content jsonb NOT NULL DEFAULT '{}'::jsonb,
  seo_title text,
  seo_description text,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','review','approved','published','archived')),
  published_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(account_id, slug)
);

CREATE TABLE IF NOT EXISTS public.woomaps_campaigns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  name text NOT NULL,
  source text,
  medium text,
  campaign text,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','active','paused','finished')),
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.woomaps_capture_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  page_id uuid REFERENCES public.woomaps_pages(id) ON DELETE SET NULL,
  campaign_id uuid REFERENCES public.woomaps_campaigns(id) ON DELETE SET NULL,
  contact_id uuid REFERENCES public.contacts(id) ON DELETE SET NULL,
  deal_id uuid REFERENCES public.deals(id) ON DELETE SET NULL,
  event_type text NOT NULL CHECK (event_type IN ('page_view','whatsapp_click','form_submit')),
  idempotency_key text NOT NULL,
  name text,
  phone text,
  email text,
  message text,
  utm jsonb NOT NULL DEFAULT '{}'::jsonb,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(account_id, idempotency_key)
);

CREATE INDEX IF NOT EXISTS idx_woomaps_projects_account ON public.woomaps_projects(account_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_woomaps_pages_public ON public.woomaps_pages(slug, status);
CREATE INDEX IF NOT EXISTS idx_woomaps_capture_account ON public.woomaps_capture_events(account_id, created_at DESC);

ALTER TABLE public.woomaps_projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.woomaps_pages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.woomaps_campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.woomaps_capture_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS woomaps_projects_account ON public.woomaps_projects;
CREATE POLICY woomaps_projects_account ON public.woomaps_projects FOR ALL USING (public.is_account_member(account_id, 'viewer')) WITH CHECK (public.is_account_member(account_id, 'agent'));
DROP POLICY IF EXISTS woomaps_pages_account ON public.woomaps_pages;
CREATE POLICY woomaps_pages_account ON public.woomaps_pages FOR ALL USING (public.is_account_member(account_id, 'viewer')) WITH CHECK (public.is_account_member(account_id, 'agent'));
DROP POLICY IF EXISTS woomaps_campaigns_account ON public.woomaps_campaigns;
CREATE POLICY woomaps_campaigns_account ON public.woomaps_campaigns FOR ALL USING (public.is_account_member(account_id, 'viewer')) WITH CHECK (public.is_account_member(account_id, 'agent'));
DROP POLICY IF EXISTS woomaps_capture_account ON public.woomaps_capture_events;
CREATE POLICY woomaps_capture_account ON public.woomaps_capture_events FOR SELECT USING (public.is_account_member(account_id, 'viewer'));
