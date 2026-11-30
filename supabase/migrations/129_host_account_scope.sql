-- Hosted white-label domains may optionally target one client account.
-- Existing reseller-level hosts remain valid with account_id NULL.
ALTER TABLE public.tenant_hosts
  ADD COLUMN IF NOT EXISTS account_id UUID REFERENCES public.accounts(id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS idx_tenant_hosts_account
  ON public.tenant_hosts(account_id)
  WHERE account_id IS NOT NULL;

COMMENT ON COLUMN public.tenant_hosts.account_id IS
  'Optional client account targeted by a custom hostname; NULL means the reseller portal.';
