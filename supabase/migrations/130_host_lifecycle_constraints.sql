-- Keep only one active host per reseller scope while allowing a replacement
-- host to remain pending during DNS/TLS provisioning.
CREATE UNIQUE INDEX IF NOT EXISTS uq_active_reseller_host_scope
  ON public.tenant_hosts(reseller_id, COALESCE(account_id, '00000000-0000-0000-0000-000000000000'::uuid))
  WHERE kind = 'reseller' AND status = 'active';

COMMENT ON INDEX public.uq_active_reseller_host_scope IS
  'Prevents concurrent active domain registrations for the same reseller or client account.';
