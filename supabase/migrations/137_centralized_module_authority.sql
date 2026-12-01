-- 137_centralized_module_authority
-- Module grants are platform decisions. Tenant members retain read access only.

ALTER TABLE public.account_modules
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'enabled',
  ADD COLUMN IF NOT EXISTS granted_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS reason TEXT,
  ADD COLUMN IF NOT EXISTS starts_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS suspended_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS suspended_reason TEXT;

ALTER TABLE public.account_modules
  DROP CONSTRAINT IF EXISTS account_modules_status_check;
ALTER TABLE public.account_modules
  ADD CONSTRAINT account_modules_status_check
  CHECK (status IN ('enabled', 'disabled', 'suspended', 'trial', 'expired'));

CREATE INDEX IF NOT EXISTS idx_account_modules_effective_state
  ON public.account_modules(account_id, module_code, status, expires_at);

DROP POLICY IF EXISTS account_modules_insert ON public.account_modules;
DROP POLICY IF EXISTS account_modules_update ON public.account_modules;
DROP POLICY IF EXISTS account_modules_delete ON public.account_modules;

-- Service-role jobs and the Mega Admin platform client perform writes. The
-- authenticated tenant surface is intentionally read-only.
CREATE POLICY account_modules_insert ON public.account_modules
  FOR INSERT WITH CHECK ((SELECT is_platform_member('mega_admin')));
CREATE POLICY account_modules_update ON public.account_modules
  FOR UPDATE USING ((SELECT is_platform_member('mega_admin')))
  WITH CHECK ((SELECT is_platform_member('mega_admin')));
CREATE POLICY account_modules_delete ON public.account_modules
  FOR DELETE USING ((SELECT is_platform_member('mega_admin')));

COMMENT ON TABLE public.account_modules IS
  'Effective account module preferences and Mega Admin grants; tenant members are read-only.';
