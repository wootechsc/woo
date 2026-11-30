import type { SupabaseClient } from '@supabase/supabase-js';

export interface AccountVisibilityTarget {
  id: string;
  owner_user_id: string | null;
  reseller_id?: string | null;
}

export interface MemberVisibilityOptions {
  accountOwnerUserId: string | null;
  accountResellerId: string | null;
  megaAdminUserIds: ReadonlySet<string>;
  resellerSuperAdminUserIds: ReadonlySet<string>;
  callerIsMegaAdmin: boolean;
}

/**
 * Determines whether a profile row should be visible as a member of the
 * target account.
 *
 * Rules:
 * 1. Platform Mega Admins (`platform_members.role = 'mega_admin'`) are the
 *    system owners and must NEVER appear in a client's or reseller's team
 *    roster (for example when impersonating a tenant or if a previous
 *    impersonation session left `profiles.account_id` pointing at a tenant).
 *    They are only shown when viewing their own platform workspace as a
 *    Mega Admin (`callerIsMegaAdmin && accountOwnerUserId === user_id`).
 * 2. Reseller Super Admins (`reseller_members.role = 'super_admin'`) belong
 *    to their own reseller workspace (where `accountResellerId` is null or
 *    they are `accountOwnerUserId`), NOT to end-client accounts under their
 *    reseller (`accountResellerId != null && accountOwnerUserId !== user_id`).
 */
export function isVisibleAccountMember(
  userId: string,
  options: MemberVisibilityOptions,
): boolean {
  if (options.megaAdminUserIds.has(userId)) {
    return (
      options.callerIsMegaAdmin &&
      options.accountOwnerUserId !== null &&
      options.accountOwnerUserId === userId
    );
  }

  if (
    options.accountResellerId &&
    options.resellerSuperAdminUserIds.has(userId) &&
    options.accountOwnerUserId !== userId
  ) {
    return false;
  }

  return true;
}

/**
 * Filter a list of profile-like rows to only the legitimate members of
 * the target account, hiding external platform/reseller administrators.
 */
export function filterVisibleAccountMemberRows<T extends { user_id: string }>(
  rows: readonly T[],
  options: MemberVisibilityOptions,
): T[] {
  return rows.filter((row) => isVisibleAccountMember(row.user_id, options));
}

/**
 * Loads platform_members (`mega_admin`) and reseller_members (`super_admin`)
 * metadata via a service-role Supabase client so server routes can exclude
 * external administrators from tenant member lists.
 */
export async function resolveAccountMemberVisibility(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  adminDb: SupabaseClient<any, any, any>,
  accountId: string,
  candidateUserIds: readonly string[],
  callerUserId: string,
): Promise<MemberVisibilityOptions> {
  const uniqueCandidateIds = Array.from(
    new Set(candidateUserIds.filter((id): id is string => Boolean(id))),
  );
  const lookupIds = Array.from(new Set([...uniqueCandidateIds, callerUserId]));

  const [accountRes, platformRes] = await Promise.all([
    adminDb
      .from('accounts')
      .select('id, owner_user_id, reseller_id')
      .eq('id', accountId)
      .maybeSingle(),
    lookupIds.length > 0
      ? adminDb
          .from('platform_members')
          .select('user_id')
          .eq('role', 'mega_admin')
          .in('user_id', lookupIds)
      : Promise.resolve({ data: [] as Array<{ user_id: string }>, error: null }),
  ]);

  const accountRow = (accountRes.data ?? null) as AccountVisibilityTarget | null;
  const accountOwnerUserId = accountRow?.owner_user_id ?? null;
  const accountResellerId = accountRow?.reseller_id ?? null;

  const megaAdminUserIds = new Set<string>(
    ((platformRes.data ?? []) as Array<{ user_id: string }>).map((r) => r.user_id),
  );
  const callerIsMegaAdmin = megaAdminUserIds.has(callerUserId);

  let resellerSuperAdminUserIds = new Set<string>();
  if (accountResellerId && uniqueCandidateIds.length > 0) {
    const { data: resellerRows } = await adminDb
      .from('reseller_members')
      .select('user_id')
      .eq('reseller_id', accountResellerId)
      .eq('role', 'super_admin')
      .in('user_id', uniqueCandidateIds);

    resellerSuperAdminUserIds = new Set<string>(
      ((resellerRows ?? []) as Array<{ user_id: string }>).map((r) => r.user_id),
    );
  }

  return {
    accountOwnerUserId,
    accountResellerId,
    megaAdminUserIds,
    resellerSuperAdminUserIds,
    callerIsMegaAdmin,
  };
}
