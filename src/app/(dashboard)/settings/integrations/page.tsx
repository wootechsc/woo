'use client';

import { IntegrationsTab } from '@/components/settings/integrations-tab';
import { StandaloneSettingsSection } from '@/components/settings/standalone-settings-section';

export default function IntegrationsPage() {
  return (
    <StandaloneSettingsSection section="integrations">
      <IntegrationsTab />
    </StandaloneSettingsSection>
  );
}
