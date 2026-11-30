'use client';

import { RoutingSettings } from '@/components/settings/routing-settings';
import { StandaloneSettingsSection } from '@/components/settings/standalone-settings-section';

export default function RoutingSettingsPage() {
  return (
    <StandaloneSettingsSection section="routing">
      <RoutingSettings />
    </StandaloneSettingsSection>
  );
}
