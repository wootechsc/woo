import { NextResponse } from 'next/server';

import { BRAND } from '@/lib/brand';
import { resellerAdminClient } from '@/lib/resellers/admin-client';
import type { ResellerBranding } from '@/lib/resellers/types';
import { normalizeHost } from '@/lib/tenancy/tenant-resolver';

export const runtime = 'nodejs';

export async function GET(request: Request) {
  try {
    const isWhitelabelEnv =
      process.env.NEXT_PUBLIC_APP_MODE === 'whitelabel' ||
      Boolean(process.env.RESELLER_ID);

    const envResellerId = process.env.RESELLER_ID?.trim() || null;
    let resellerId = envResellerId;

    const admin = resellerAdminClient();

    // If no explicit RESELLER_ID in env, try resolving by host header
    if (!resellerId) {
      const hostHeader = request.headers.get('host') ?? '';
      const normalizedHost = normalizeHost(hostHeader);
      if (normalizedHost) {
        const { data: hostRow } = await admin
          .from('tenant_hosts')
          .select('reseller_id')
          .eq('host', normalizedHost)
          .eq('status', 'active')
          .maybeSingle();

        if (hostRow?.reseller_id) {
          resellerId = hostRow.reseller_id;
        }
      }
    }

    if (resellerId) {
      const { data: reseller } = await admin
        .from('resellers')
        .select('name, branding')
        .eq('id', resellerId)
        .maybeSingle();

      if (reseller) {
        const b = (reseller.branding ?? {}) as ResellerBranding;
        return NextResponse.json({
          isWhitelabel: isWhitelabelEnv || true,
          brand_name: b.brand_name || reseller.name || BRAND.name,
          brand_short: b.brand_short || reseller.name.slice(0, 15) || BRAND.shortName,
          tagline: b.tagline || BRAND.tagline,
          logo_url: b.logo_url || null,
          logo_dark_url: b.logo_dark_url || null,
          favicon_url: b.favicon_url || null,
          primary_color: b.primary_color || '#059669',
          theme_preset: b.theme_preset || 'emerald',
          support_url: b.support_url || BRAND.url,
          terms_url: b.terms_url || null,
          onboarding_completed: b.onboarding_completed ?? false,
        });
      }
    }

    // Default platform branding
    return NextResponse.json({
      isWhitelabel: isWhitelabelEnv,
      brand_name: BRAND.name,
      brand_short: BRAND.shortName,
      tagline: BRAND.tagline,
      logo_url: null,
      logo_dark_url: null,
      favicon_url: null,
      primary_color: '#FF6600',
      theme_preset: 'wootech',
      support_url: BRAND.url,
      terms_url: null,
      onboarding_completed: true,
    });
  } catch (err) {
    console.error('[public/branding] route error:', err);
    return NextResponse.json({
      isWhitelabel: false,
      brand_name: BRAND.name,
      brand_short: BRAND.shortName,
      tagline: BRAND.tagline,
      logo_url: null,
      logo_dark_url: null,
      favicon_url: null,
      primary_color: '#FF6600',
      theme_preset: 'wootech',
      support_url: BRAND.url,
      terms_url: null,
      onboarding_completed: true,
    });
  }
}
