import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SETTINGS_SECTIONS } from '@/components/settings/settings-sections';
import { canEditSettings, canManageMembers, type AccountRole } from '@/lib/auth/roles';
import type { ModuleCode } from '@/lib/saas/modules';
import { VERTICAL_MODULES } from '@/lib/verticals/catalog';
import { buildCompanyNavItems, getActiveCompanyNavHref } from './company-nav';

function navigationFor(role: AccountRole, modules: readonly ModuleCode[] = []) {
  return buildCompanyNavItems({
    canManageMembers: canManageMembers(role),
    canEditSettings: canEditSettings(role),
    hasActiveModule: (code) => modules.includes(code),
  });
}

describe('company sidebar navigation', () => {
  it('groups enabled destinations in display order and links to implemented pages and tabs', () => {
    const modules = [
      'inbox', 'crm', 'tasks', 'prospecting', 'cadences',
      'broadcasts', 'automations', 'flows', 'ai_agents', 'real_estate',
    ] as const;
    const items = navigationFor('owner', modules);
    expect(items.map(({ group }) => group).filter((group, index, groups) => group !== groups[index - 1]))
      .toEqual(['support', 'crm', 'campaigns', 'channels', 'ai', 'settings']);

    for (const { href } of items) {
      const [pathname, query] = href.split('?');
      const route = pathname.startsWith('/modules/') ? '/modules/[module]' : pathname;
      expect(existsSync(join(process.cwd(), 'src/app/(dashboard)', route, 'page.tsx')), href).toBe(true);
      if (query) {
        expect(pathname).toBe('/settings');
        expect(SETTINGS_SECTIONS).toContain(new URLSearchParams(query).get('tab'));
      }
    }
  });

  it('keeps operator and coordinator links within their existing capabilities', () => {
    const modules = ['broadcasts', 'automations', 'ai_agents'] as const;
    for (const role of ['agent', 'viewer'] as const) {
      const hrefs = navigationFor(role, modules).map(({ href }) => href);
      expect(hrefs).toEqual([
        '/inbox', '/notifications', '/settings?tab=quick-replies',
        '/contacts', '/agenda', '/woomaps',
      ]);
    }

    const coordinatorHrefs = navigationFor('coordinator', modules).map(({ href }) => href);
    expect(coordinatorHrefs).toContain('/settings?tab=segment');
    expect(coordinatorHrefs).not.toContain('/admin');
    for (const tab of ['integrations', 'members', 'routing']) {
      expect(coordinatorHrefs).not.toContain(`/settings?tab=${tab}`);
      expect(navigationFor('admin').map(({ href }) => href)).toContain(`/settings?tab=${tab}`);
    }
  });

  it('keeps module-dependent links hidden until enabled and preserves vertical destinations', () => {
    const disabled = navigationFor('admin').map(({ href }) => href);
    for (const href of [
      '/tasks', '/pipelines', '/prospecting', '/cadences',
      '/broadcasts', '/automations', '/flows', '/agents', '/modules',
    ]) {
      expect(disabled).not.toContain(href);
    }

    for (const { code, slug } of VERTICAL_MODULES) {
      expect(navigationFor('admin', [code]).map(({ href }) => href)).toContain(`/modules/${slug}`);
    }
    const multiVertical = navigationFor('admin', ['medical_clinic', 'real_estate']);
    expect(multiVertical.filter(({ href }) => href.startsWith('/modules')).map(({ href }) => href))
      .toEqual(['/modules']);
  });

  it('selects the visible settings shortcut and falls back to general settings for other tabs', () => {
    const items = navigationFor('admin');
    for (const tab of ['quick-replies', 'integrations', 'members', 'routing', 'segment']) {
      expect(getActiveCompanyNavHref('/settings', tab, items)).toBe(`/settings?tab=${tab}`);
    }
    for (const tab of [null, 'overview', 'profile', 'unknown']) {
      expect(getActiveCompanyNavHref('/settings', tab, items)).toBe('/settings');
    }
    expect(getActiveCompanyNavHref('/settings', 'members', navigationFor('agent'))).toBeUndefined();
  });

  it('matches nested pages on route boundaries and ignores settings tabs elsewhere', () => {
    const items = navigationFor('admin', ['flows']);
    expect(getActiveCompanyNavHref('/flows/123/runs', 'segment', items)).toBe('/flows');
    expect(getActiveCompanyNavHref('/flows-other', null, items)).toBeUndefined();
    expect(getActiveCompanyNavHref('/dashboard', null, items)).toBe('/dashboard');
    expect(getActiveCompanyNavHref('/dashboard/other', null, items)).toBeUndefined();
  });
});
