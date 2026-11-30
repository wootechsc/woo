import { createClient, type SupabaseClient } from '@supabase/supabase-js';

import { getDataSource } from '@/lib/resellers/data-source';
import { isPlatformHost, resolveTenantByHost } from '@/lib/tenancy/tenant-resolver';
import { resellerAdminClient } from '@/lib/resellers/admin-client';

/** Creates a service-role client for the tenant selected by the request host. */
export async function getRequestAdminClient(
  host: string
): Promise<SupabaseClient> {
  const tenant = await resolveTenantByHost(host);
  if (!tenant || tenant.kind === 'platform' || !tenant.resellerId) {
    if (host.trim() && !tenant && !isPlatformHost(host)) {
      throw new Error('TENANT_HOST_UNRESOLVED');
    }
    return createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    );
  }

  const dataSource = await getDataSource(tenant.resellerId);
  if (!dataSource) throw new Error('Tenant data source is not configured');
  return createClient(
    dataSource.supabaseUrl,
    dataSource.supabaseServiceRoleKey.reveal()
  );
}

/** Lists configured hosted tenant clients for scheduler work. */
export async function getHostedTenantAdminClients(): Promise<
  Array<{ resellerId: string; db: SupabaseClient }>
> {
  const { data, error } = await resellerAdminClient()
    .from('reseller_data_sources')
    .select('reseller_id')
    .eq('status', 'ok');
  if (error) throw new Error(`Failed to list hosted tenants: ${error.message}`);

  const clients: Array<{ resellerId: string; db: SupabaseClient }> = [];
  for (const row of data ?? []) {
    const source = await getDataSource(row.reseller_id);
    if (!source) continue;
    const db = createClient(
      source.supabaseUrl,
      source.supabaseServiceRoleKey.reveal()
    );
    clients.push({ resellerId: row.reseller_id, db });
  }
  return clients;
}
