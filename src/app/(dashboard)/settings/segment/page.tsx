'use client';

import { SegmentSettings } from '@/components/settings/segment-settings';
import { StandaloneSettingsSection } from '@/components/settings/standalone-settings-section';

export default function SegmentSettingsPage() {
  return (
    <StandaloneSettingsSection section="segment">
      <SegmentSettings />
    </StandaloneSettingsSection>
  );
}
