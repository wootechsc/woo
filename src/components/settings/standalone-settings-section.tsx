'use client';

import { useEffect, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';

import { useAuth } from '@/hooks/use-auth';
import {
  SECTION_META,
  type SettingsSection,
} from '@/components/settings/settings-sections';

export function StandaloneSettingsSection({
  section,
  children,
}: {
  section: SettingsSection;
  children: ReactNode;
}) {
  const router = useRouter();
  const { accountRole, isMegaAdmin, isSuperAdmin, profileLoading } = useAuth();
  const isOperator = accountRole === 'agent' || accountRole === 'viewer';
  const isRestricted =
    (isOperator && !!SECTION_META[section]?.adminOnly) ||
    ((isMegaAdmin || isSuperAdmin) && section === 'segment');

  useEffect(() => {
    if (!profileLoading && isRestricted) {
      router.replace('/settings?tab=profile');
    }
  }, [profileLoading, isRestricted, router]);

  if (isRestricted) {
    return null;
  }

  return <div className="min-w-0">{children}</div>;
}
