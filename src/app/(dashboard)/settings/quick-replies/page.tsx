'use client';

import { QuickRepliesManager } from '@/components/settings/quick-replies-manager';
import { StandaloneSettingsSection } from '@/components/settings/standalone-settings-section';

export default function QuickRepliesSettingsPage() {
  return (
    <StandaloneSettingsSection section="quick-replies">
      <QuickRepliesManager />
    </StandaloneSettingsSection>
  );
}
