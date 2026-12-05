-- ============================================================
-- 141_attribution_and_revenue.sql
--
-- Campaign -> contact -> conversation -> deal -> paid revenue chain.
-- Touches are immutable; deal attribution is snapshotted when the deal
-- is won so a later click cannot rewrite historical revenue.
-- ============================================================

-- ------------------------------------------------------------
-- 1. Trackable links (owned by Woo, no external dependency)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.attribution_links (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id      uuid NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  token           text NOT NULL UNIQUE,
  label           text,
  target_url      text,
  default_source  text,
  default_medium  text,
  default_campaign text,
  default_content text,
  default_term    text,
  is_active       boolean NOT NULL DEFAULT true,
  created_by_user_id uuid,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_attribution_links_account
  ON public.attribution_links(account_id, is_active);

ALTER TABLE public.attribution_links ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS attribution_links_access ON public.attribution_links;
CREATE POLICY attribution_links_access ON public.attribution_links FOR ALL
  USING (is_account_member(account_id) OR (SELECT is_platform_member('mega_admin')));

-- ------------------------------------------------------------
-- 2. Immutable attribution touches
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.attribution_touches (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id      uuid NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  contact_id      uuid REFERENCES public.contacts(id) ON DELETE SET NULL,
  conversation_id uuid REFERENCES public.conversations(id) ON DELETE SET NULL,
  deal_id         uuid REFERENCES public.deals(id) ON DELETE SET NULL,
  link_id         uuid REFERENCES public.attribution_links(id) ON DELETE SET NULL,
  provider        text NOT NULL DEFAULT 'woo',
  source          text,
  medium          text,
  campaign        text,
  content         text,
  term            text,
  click_id        text,
  ad_id           text,
  adset_id        text,
  campaign_id     text,
  referrer        text,
  landing_url     text,
  metadata        jsonb NOT NULL DEFAULT '{}'::jsonb,
  identified      boolean NOT NULL DEFAULT false,
  touched_at      timestamptz NOT NULL DEFAULT now(),
  created_at      timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_attribution_touches_account_time
  ON public.attribution_touches(account_id, touched_at DESC);
CREATE INDEX IF NOT EXISTS idx_attribution_touches_contact
  ON public.attribution_touches(account_id, contact_id, touched_at DESC);
CREATE INDEX IF NOT EXISTS idx_attribution_touches_conversation
  ON public.attribution_touches(conversation_id, touched_at DESC);
CREATE INDEX IF NOT EXISTS idx_attribution_touches_campaign
  ON public.attribution_touches(account_id, campaign, touched_at DESC);
CREATE INDEX IF NOT EXISTS idx_attribution_touches_click
  ON public.attribution_touches(account_id, click_id)
  WHERE click_id IS NOT NULL;

ALTER TABLE public.attribution_touches ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS attribution_touches_access ON public.attribution_touches;
CREATE POLICY attribution_touches_access ON public.attribution_touches FOR ALL
  USING (is_account_member(account_id) OR (SELECT is_platform_member('mega_admin')));

-- ------------------------------------------------------------
-- 3. Deal attribution snapshot (first/last identified contact)
-- ------------------------------------------------------------
ALTER TABLE public.deals
  ADD COLUMN IF NOT EXISTS attribution_touch_id uuid REFERENCES public.attribution_touches(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS attribution_first_touch_id uuid REFERENCES public.attribution_touches(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS attribution_source text,
  ADD COLUMN IF NOT EXISTS attribution_medium text,
  ADD COLUMN IF NOT EXISTS attribution_campaign text,
  ADD COLUMN IF NOT EXISTS attribution_content text,
  ADD COLUMN IF NOT EXISTS attribution_term text,
  ADD COLUMN IF NOT EXISTS attributed_at timestamptz;

CREATE INDEX IF NOT EXISTS idx_deals_attribution_campaign
  ON public.deals(account_id, attribution_campaign);

-- ------------------------------------------------------------
-- 4. Paid revenue attribution (idempotent by provider event)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.attribution_revenue (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id         uuid NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  deal_id            uuid REFERENCES public.deals(id) ON DELETE SET NULL,
  contact_id         uuid REFERENCES public.contacts(id) ON DELETE SET NULL,
  order_id           uuid,
  payment_id         uuid,
  provider           text NOT NULL,
  provider_event_id  text NOT NULL,
  provider_payment_id text,
  amount_cents       integer NOT NULL CHECK (amount_cents >= 0),
  currency           text NOT NULL DEFAULT 'BRL',
  status             text NOT NULL DEFAULT 'paid'
                       CHECK (status IN ('paid', 'refunded', 'partially_refunded', 'failed')),
  campaign           text,
  source             text,
  content            text,
  occurred_at        timestamptz NOT NULL DEFAULT now(),
  created_at         timestamptz NOT NULL DEFAULT now(),
  UNIQUE(provider, provider_event_id)
);

CREATE INDEX IF NOT EXISTS idx_attribution_revenue_account_time
  ON public.attribution_revenue(account_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_attribution_revenue_deal
  ON public.attribution_revenue(deal_id, status);
CREATE INDEX IF NOT EXISTS idx_attribution_revenue_payment
  ON public.attribution_revenue(payment_id);

ALTER TABLE public.attribution_revenue ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS attribution_revenue_access ON public.attribution_revenue;
CREATE POLICY attribution_revenue_access ON public.attribution_revenue FOR ALL
  USING (is_account_member(account_id) OR (SELECT is_platform_member('mega_admin')));

-- ------------------------------------------------------------
-- 5. Link unidentified touches to a contact when identity resolves
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.link_attribution_touches(
  p_account_id uuid,
  p_contact_id uuid,
  p_conversation_id uuid,
  p_click_id text
)
RETURNS integer AS $$
DECLARE
  v_count integer;
BEGIN
  WITH linked AS (
    UPDATE public.attribution_touches
       SET contact_id = p_contact_id,
           conversation_id = COALESCE(conversation_id, p_conversation_id),
           identified = true
     WHERE account_id = p_account_id
       AND contact_id IS NULL
       AND (
         (p_click_id IS NOT NULL AND click_id = p_click_id)
         OR (p_conversation_id IS NOT NULL AND conversation_id = p_conversation_id)
       )
    RETURNING 1
  )
  SELECT COUNT(*) INTO v_count FROM linked;
  RETURN v_count;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

GRANT EXECUTE ON FUNCTION public.link_attribution_touches(uuid, uuid, uuid, text) TO service_role;

-- ------------------------------------------------------------
-- 6. Revenue report RPC (server-side aggregation, tenant-scoped)
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.attribution_report(
  p_account_id uuid,
  p_from timestamptz,
  p_to timestamptz,
  p_campaign text DEFAULT NULL,
  p_source text DEFAULT NULL,
  p_content text DEFAULT NULL
)
RETURNS TABLE (
  campaign text,
  source text,
  content text,
  contacts bigint,
  conversations bigint,
  deals_won bigint,
  paid_sales bigint,
  revenue_cents bigint
) AS $$
  WITH touches AS (
    SELECT *
      FROM public.attribution_touches t
     WHERE t.account_id = p_account_id
       AND t.touched_at >= p_from
       AND t.touched_at <= p_to
       AND (p_campaign IS NULL OR t.campaign = p_campaign)
       AND (p_source IS NULL OR t.source = p_source)
       AND (p_content IS NULL OR t.content = p_content)
       AND (
         auth.uid() IS NULL
         OR is_account_member(p_account_id)
         OR (SELECT is_platform_member('mega_admin'))
       )
  ),
  won_deals AS (
    SELECT d.*
      FROM public.deals d
     WHERE d.account_id = p_account_id
       AND d.status = 'won'
       AND COALESCE(d.attributed_at, d.updated_at) >= p_from
       AND COALESCE(d.attributed_at, d.updated_at) <= p_to
       AND (p_campaign IS NULL OR d.attribution_campaign = p_campaign)
       AND (p_source IS NULL OR d.attribution_source = p_source)
       AND (p_content IS NULL OR d.attribution_content = p_content)
       AND (auth.uid() IS NULL OR is_account_member(p_account_id) OR (SELECT is_platform_member('mega_admin')))
  ),
  paid AS (
    SELECT r.*
      FROM public.attribution_revenue r
     WHERE r.account_id = p_account_id
       AND r.status = 'paid'
       AND r.occurred_at >= p_from
       AND r.occurred_at <= p_to
       AND (p_campaign IS NULL OR r.campaign = p_campaign)
       AND (p_source IS NULL OR r.source = p_source)
       AND (p_content IS NULL OR r.content = p_content)
       AND (auth.uid() IS NULL OR is_account_member(p_account_id) OR (SELECT is_platform_member('mega_admin')))
  ),
  grouped AS (
    SELECT
      COALESCE(campaign, 'Não identificada') AS campaign,
      COALESCE(source, 'Não identificada') AS source,
      content,
      COUNT(DISTINCT contact_id) AS contacts,
      COUNT(DISTINCT conversation_id) AS conversations,
      0::bigint AS deals_won,
      0::bigint AS paid_sales,
      0::bigint AS revenue_cents
    FROM touches
    GROUP BY 1, 2, 3
    UNION ALL
    SELECT
      COALESCE(attribution_campaign, 'Não identificada'),
      COALESCE(attribution_source, 'Não identificada'),
      attribution_content,
      0::bigint,
      0::bigint,
      COUNT(*)::bigint,
      0::bigint,
      0::bigint
    FROM won_deals
    GROUP BY 1, 2, 3
    UNION ALL
    SELECT
      COALESCE(campaign, 'Não identificada'),
      COALESCE(source, 'Não identificada'),
      content,
      0::bigint,
      0::bigint,
      0::bigint,
      COUNT(*)::bigint,
      COALESCE(SUM(amount_cents), 0)::bigint
    FROM paid
    GROUP BY 1, 2, 3
  )
  SELECT
    campaign,
    source,
    content,
    SUM(contacts)::bigint AS contacts,
    SUM(conversations)::bigint AS conversations,
    SUM(deals_won)::bigint AS deals_won,
    SUM(paid_sales)::bigint AS paid_sales,
    SUM(revenue_cents)::bigint AS revenue_cents
  FROM grouped
  GROUP BY 1, 2, 3
  ORDER BY 8 DESC, 4 DESC;
$$ LANGUAGE sql SECURITY DEFINER SET search_path = public;

GRANT EXECUTE ON FUNCTION public.attribution_report(uuid, timestamptz, timestamptz, text, text, text) TO service_role, authenticated;

-- ------------------------------------------------------------
-- 7. Trigger: snapshot attribution when a deal is won
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.snapshot_deal_attribution()
RETURNS trigger AS $$
DECLARE
  last_touch record;
  first_touch record;
BEGIN
  IF NEW.status <> 'won' OR NEW.contact_id IS NULL OR NEW.attributed_at IS NOT NULL THEN
    RETURN NEW;
  END IF;

  SELECT * INTO last_touch
    FROM public.attribution_touches
   WHERE account_id = NEW.account_id AND contact_id = NEW.contact_id
   ORDER BY touched_at DESC
   LIMIT 1;
  IF last_touch.id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT * INTO first_touch
    FROM public.attribution_touches
   WHERE account_id = NEW.account_id AND contact_id = NEW.contact_id
   ORDER BY touched_at ASC
   LIMIT 1;

  NEW.attribution_touch_id := last_touch.id;
  NEW.attribution_first_touch_id := COALESCE(first_touch.id, last_touch.id);
  NEW.attribution_source := COALESCE(last_touch.source, first_touch.source);
  NEW.attribution_medium := COALESCE(last_touch.medium, first_touch.medium);
  NEW.attribution_campaign := COALESCE(last_touch.campaign, first_touch.campaign);
  NEW.attribution_content := COALESCE(last_touch.content, first_touch.content);
  NEW.attribution_term := COALESCE(last_touch.term, first_touch.term);
  NEW.attributed_at := now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_snapshot_deal_attribution ON public.deals;
CREATE TRIGGER trg_snapshot_deal_attribution
  BEFORE INSERT OR UPDATE ON public.deals
  FOR EACH ROW
  EXECUTE FUNCTION public.snapshot_deal_attribution();