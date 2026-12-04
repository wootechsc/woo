-- ============================================================
-- 142_catalog_proposals_orders.sql
--
-- Lightweight commercial flow: catalog -> proposal -> order -> Pix.
-- Money is always stored in integer cents. Totals are recomputed
-- server-side; the client never controls the charged amount.
-- ============================================================

-- ------------------------------------------------------------
-- 1. Catalog
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.catalog_products (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id      uuid NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  name            text NOT NULL,
  description     text,
  sku             text,
  price_cents     integer NOT NULL CHECK (price_cents >= 0),
  currency        text NOT NULL DEFAULT 'BRL',
  is_active       boolean NOT NULL DEFAULT true,
  metadata        jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_by_user_id uuid,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_catalog_products_account
  ON public.catalog_products(account_id, is_active, name);
CREATE UNIQUE INDEX IF NOT EXISTS uq_catalog_products_sku
  ON public.catalog_products(account_id, sku)
  WHERE sku IS NOT NULL;

ALTER TABLE public.catalog_products ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS catalog_products_access ON public.catalog_products;
CREATE POLICY catalog_products_access ON public.catalog_products FOR ALL
  USING (is_account_member(account_id) OR (SELECT is_platform_member('mega_admin')));

-- ------------------------------------------------------------
-- 2. Proposals
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.proposals (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id       uuid NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  contact_id       uuid REFERENCES public.contacts(id) ON DELETE SET NULL,
  conversation_id  uuid REFERENCES public.conversations(id) ON DELETE SET NULL,
  deal_id          uuid REFERENCES public.deals(id) ON DELETE SET NULL,
  title            text NOT NULL,
  notes            text,
  status           text NOT NULL DEFAULT 'draft'
                     CHECK (status IN ('draft', 'sent', 'accepted', 'declined', 'expired')),
  public_token     text NOT NULL UNIQUE,
  currency         text NOT NULL DEFAULT 'BRL',
  subtotal_cents   integer NOT NULL DEFAULT 0 CHECK (subtotal_cents >= 0),
  discount_cents   integer NOT NULL DEFAULT 0 CHECK (discount_cents >= 0),
  total_cents      integer NOT NULL DEFAULT 0 CHECK (total_cents >= 0),
  valid_until      timestamptz,
  metadata         jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_by_user_id uuid,
  sent_at          timestamptz,
  accepted_at      timestamptz,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_proposals_account
  ON public.proposals(account_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_proposals_contact
  ON public.proposals(account_id, contact_id);

ALTER TABLE public.proposals ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS proposals_access ON public.proposals;
CREATE POLICY proposals_access ON public.proposals FOR ALL
  USING (is_account_member(account_id) OR (SELECT is_platform_member('mega_admin')));

CREATE TABLE IF NOT EXISTS public.proposal_items (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  proposal_id      uuid NOT NULL REFERENCES public.proposals(id) ON DELETE CASCADE,
  product_id       uuid REFERENCES public.catalog_products(id) ON DELETE SET NULL,
  description      text NOT NULL,
  quantity         numeric(12,2) NOT NULL DEFAULT 1 CHECK (quantity > 0),
  unit_price_cents integer NOT NULL CHECK (unit_price_cents >= 0),
  total_cents      integer NOT NULL CHECK (total_cents >= 0),
  position         integer NOT NULL DEFAULT 0,
  created_at       timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_proposal_items_proposal
  ON public.proposal_items(proposal_id, position);

ALTER TABLE public.proposal_items ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS proposal_items_access ON public.proposal_items;
CREATE POLICY proposal_items_access ON public.proposal_items FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM public.proposals p
       WHERE p.id = proposal_items.proposal_id
         AND (is_account_member(p.account_id) OR (SELECT is_platform_member('mega_admin')))
    )
  );

-- ------------------------------------------------------------
-- 3. Orders
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.orders (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id          uuid NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  proposal_id         uuid REFERENCES public.proposals(id) ON DELETE SET NULL,
  contact_id          uuid REFERENCES public.contacts(id) ON DELETE SET NULL,
  conversation_id     uuid REFERENCES public.conversations(id) ON DELETE SET NULL,
  deal_id             uuid REFERENCES public.deals(id) ON DELETE SET NULL,
  number              text,
  status              text NOT NULL DEFAULT 'pending'
                        CHECK (status IN ('pending', 'paid', 'cancelled', 'refunded', 'expired')),
  currency            text NOT NULL DEFAULT 'BRL',
  subtotal_cents      integer NOT NULL DEFAULT 0 CHECK (subtotal_cents >= 0),
  discount_cents      integer NOT NULL DEFAULT 0 CHECK (discount_cents >= 0),
  total_cents         integer NOT NULL DEFAULT 0 CHECK (total_cents >= 0),
  provider            text,
  provider_billing_id text,
  payment_id          uuid REFERENCES public.pix_payments(id) ON DELETE SET NULL,
  checkout_url        text,
  metadata            jsonb NOT NULL DEFAULT '{}'::jsonb,
  paid_at             timestamptz,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_orders_account
  ON public.orders(account_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_provider_billing
  ON public.orders(provider, provider_billing_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_orders_number
  ON public.orders(account_id, number)
  WHERE number IS NOT NULL;

ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS orders_access ON public.orders;
CREATE POLICY orders_access ON public.orders FOR ALL
  USING (is_account_member(account_id) OR (SELECT is_platform_member('mega_admin')));

CREATE TABLE IF NOT EXISTS public.order_items (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id         uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  product_id       uuid REFERENCES public.catalog_products(id) ON DELETE SET NULL,
  description      text NOT NULL,
  quantity         numeric(12,2) NOT NULL DEFAULT 1 CHECK (quantity > 0),
  unit_price_cents integer NOT NULL CHECK (unit_price_cents >= 0),
  total_cents      integer NOT NULL CHECK (total_cents >= 0),
  position         integer NOT NULL DEFAULT 0,
  created_at       timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_order_items_order
  ON public.order_items(order_id, position);

ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS order_items_access ON public.order_items;
CREATE POLICY order_items_access ON public.order_items FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM public.orders o
       WHERE o.id = order_items.order_id
         AND (is_account_member(o.account_id) OR (SELECT is_platform_member('mega_admin')))
    )
  );

-- ------------------------------------------------------------
-- 4. Link revenue rows to orders (both tables now exist)
-- ------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'attribution_revenue_order_id_fkey'
  ) THEN
    ALTER TABLE public.attribution_revenue
      ADD CONSTRAINT attribution_revenue_order_id_fkey
      FOREIGN KEY (order_id) REFERENCES public.orders(id) ON DELETE SET NULL;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'attribution_revenue_payment_id_fkey'
  ) THEN
    ALTER TABLE public.attribution_revenue
      ADD CONSTRAINT attribution_revenue_payment_id_fkey
      FOREIGN KEY (payment_id) REFERENCES public.pix_payments(id) ON DELETE SET NULL;
  END IF;
END $$;

-- ------------------------------------------------------------
-- 5. updated_at triggers
-- ------------------------------------------------------------
DROP TRIGGER IF EXISTS trg_catalog_products_updated_at ON public.catalog_products;
CREATE TRIGGER trg_catalog_products_updated_at
  BEFORE UPDATE ON public.catalog_products
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

DROP TRIGGER IF EXISTS trg_proposals_updated_at ON public.proposals;
CREATE TRIGGER trg_proposals_updated_at
  BEFORE UPDATE ON public.proposals
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

DROP TRIGGER IF EXISTS trg_orders_updated_at ON public.orders;
CREATE TRIGGER trg_orders_updated_at
  BEFORE UPDATE ON public.orders
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- ------------------------------------------------------------
-- 6. Atomically accept a proposal and create its order
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.accept_proposal(
  p_proposal_id uuid,
  p_account_id uuid
)
RETURNS uuid AS $$
DECLARE
  v_proposal public.proposals%ROWTYPE;
  v_order_id uuid;
  v_number text;
BEGIN
  SELECT * INTO v_proposal
    FROM public.proposals
   WHERE id = p_proposal_id AND account_id = p_account_id
   FOR UPDATE;
  IF v_proposal.id IS NULL THEN
    RAISE EXCEPTION 'proposal_not_found';
  END IF;
  IF v_proposal.status = 'accepted' THEN
    SELECT id INTO v_order_id FROM public.orders WHERE proposal_id = v_proposal.id LIMIT 1;
    IF v_order_id IS NOT NULL THEN
      RETURN v_order_id;
    END IF;
  END IF;
  IF v_proposal.status NOT IN ('sent', 'draft') THEN
    RAISE EXCEPTION 'proposal_not_acceptable';
  END IF;
  IF v_proposal.valid_until IS NOT NULL AND v_proposal.valid_until < now() THEN
    UPDATE public.proposals SET status = 'expired' WHERE id = v_proposal.id;
    RAISE EXCEPTION 'proposal_expired';
  END IF;

  v_number := 'PED-' || to_char(now(), 'YYYYMMDD') || '-' ||
              lpad((floor(random() * 100000))::int::text, 5, '0');

  INSERT INTO public.orders (
    account_id, proposal_id, contact_id, conversation_id, deal_id,
    number, status, currency, subtotal_cents, discount_cents, total_cents,
    metadata
  ) VALUES (
    v_proposal.account_id, v_proposal.id, v_proposal.contact_id,
    v_proposal.conversation_id, v_proposal.deal_id,
    v_number, 'pending', v_proposal.currency,
    v_proposal.subtotal_cents, v_proposal.discount_cents, v_proposal.total_cents,
    jsonb_build_object('source', 'proposal_accept')
  ) RETURNING id INTO v_order_id;

  INSERT INTO public.order_items (
    order_id, product_id, description, quantity, unit_price_cents, total_cents, position
  )
  SELECT v_order_id, product_id, description, quantity, unit_price_cents, total_cents, position
    FROM public.proposal_items
   WHERE proposal_id = v_proposal.id
   ORDER BY position;

  UPDATE public.proposals
     SET status = 'accepted', accepted_at = now()
   WHERE id = v_proposal.id;

  RETURN v_order_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

GRANT EXECUTE ON FUNCTION public.accept_proposal(uuid, uuid) TO service_role;
