'use client';

import { MembersTab } from '@/components/settings/members-tab';
import { StandaloneSettingsSection } from '@/components/settings/standalone-settings-section';

export default function MembersSettingsPage() {
  return (
    <StandaloneSettingsSection section="members">
      <MembersTab />
    </StandaloneSettingsSection>
  );
}
