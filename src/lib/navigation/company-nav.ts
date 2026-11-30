import {
  Bell,
  Bot,
  Boxes,
  Building2,
  Car,
  ClipboardList,
  Compass,
  FastForward,
  Gavel,
  GitBranch,
  HeartPulse,
  LayoutDashboard,
  CalendarDays,
  MessageSquare,
  PlugZap,
  Radio,
  Route,
  Settings,
  SlidersHorizontal,
  Scissors,
  ShieldCheck,
  Smartphone,
  Store,
  Users,
  UsersRound,
  Workflow,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import type { ModuleCode } from '@/lib/saas/modules';
import {
  VERTICAL_MODULES,
  type VerticalModuleCode,
} from '@/lib/verticals/catalog';

export const COMPANY_NAV_GROUP_LABELS = {
  support: 'groupSupport',
  crm: 'groupCrm',
  campaigns: 'groupCampaigns',
  channels: 'groupChannels',
  ai: 'groupAi',
  settings: 'groupSettings',
} as const;

export type CompanyNavGroup = keyof typeof COMPANY_NAV_GROUP_LABELS;

export interface CompanyNavItem {
  href: string;
  /** Translation key under `Sidebar`, OR literal `label` for dynamic vertical entries. */
  labelKey?: string;
  label?: string;
  icon: LucideIcon;
  moduleCode?: ModuleCode;
  group: CompanyNavGroup;
  adminOnly?: boolean;
  beta?: boolean;
}

const VERTICAL_ICONS: Record<VerticalModuleCode, LucideIcon> = {
  real_estate: Building2,
  medical_clinic: HeartPulse,
  medical_clinic_commercial: HeartPulse,
  legal_services: Gavel,
  automotive: Car,
  barbershop: Scissors,
  construction_store: Store,
};

export interface BuildCompanyNavParams {
  canManageMembers: boolean;
  canEditSettings: boolean;
  hasActiveModule: (code: ModuleCode) => boolean;
}

export function buildCompanyNavItems({
  canManageMembers,
  canEditSettings,
  hasActiveModule,
}: BuildCompanyNavParams): CompanyNavItem[] {
  const isAdminPlus = canManageMembers || canEditSettings;
  const items: CompanyNavItem[] = [];

  if (canManageMembers) {
    items.push({
      href: '/admin',
      labelKey: 'admin',
      icon: ShieldCheck,
      group: 'support',
      adminOnly: true,
    });
    items.push({
      href: '/dashboard',
      labelKey: 'dashboard',
      icon: LayoutDashboard,
      group: 'support',
      adminOnly: true,
    });
  }

  items.push({
    href: '/inbox',
    labelKey: 'inbox',
    icon: MessageSquare,
    moduleCode: 'inbox',
    group: 'support',
  });
  items.push({
    href: '/notifications',
    labelKey: 'notifications',
    icon: Bell,
    group: 'support',
  });
  items.push({
    href: '/settings/quick-replies',
    labelKey: 'quickReplies',
    icon: Zap,
    group: 'support',
  });


  items.push({
    href: '/contacts',
    labelKey: 'contacts',
    icon: Users,
    moduleCode: 'crm',
    group: 'crm',
  });

  if (hasActiveModule('tasks')) {
    items.push({
      href: '/tasks',
      labelKey: 'tasks',
      icon: ClipboardList,
      moduleCode: 'tasks',
      group: 'crm',
    });
  }

  if (hasActiveModule('crm')) {
    items.push({
      href: '/pipelines',
      labelKey: 'pipelines',
      icon: GitBranch,
      moduleCode: 'crm',
      group: 'crm',
    });
  }
  items.push({
    href: '/agenda',
    labelKey: 'agenda',
    icon: CalendarDays,
    group: 'crm',
  });

  // Dynamic vertical module entry:
  // 0 active verticals -> hidden
  // 1 active vertical -> direct link to /modules/<slug> with its own name & icon
  // 2+ active verticals -> /modules overview
  const activeVerticals = VERTICAL_MODULES.filter((v) =>
    hasActiveModule(v.code)
  );
  if (activeVerticals.length === 1) {
    const onlyVertical = activeVerticals[0];
    items.push({
      href: `/modules/${onlyVertical.slug}`,
      label: onlyVertical.name,
      icon: VERTICAL_ICONS[onlyVertical.code] ?? Boxes,
      moduleCode: onlyVertical.code,
      group: 'crm',
    });
  } else if (activeVerticals.length > 1) {
    items.push({
      href: '/modules',
      labelKey: 'modules',
      icon: Boxes,
      group: 'crm',
    });
  }

  if (hasActiveModule('prospecting')) {
    items.push({
      href: '/prospecting',
      labelKey: 'prospecting',
      icon: Compass,
      moduleCode: 'prospecting',
      group: 'crm',
    });
  }
  items.push({
    href: '/woomaps',
    label: 'WooMaps',
    icon: Compass,
    group: 'campaigns',
  });
  if (hasActiveModule('cadences')) {
    items.push({
      href: '/cadences',
      labelKey: 'cadences',
      icon: FastForward,
      moduleCode: 'cadences',
      group: 'campaigns',
    });
  }
  if (isAdminPlus) {
    if (hasActiveModule('broadcasts')) {
      items.push({
        href: '/broadcasts',
        labelKey: 'broadcasts',
        icon: Radio,
        moduleCode: 'broadcasts',
        group: 'campaigns',
        adminOnly: true,
      });
    }
    if (hasActiveModule('automations')) {
      items.push({
        href: '/automations',
        labelKey: 'automations',
        icon: Zap,
        moduleCode: 'automations',
        group: 'campaigns',
        adminOnly: true,
      });
    }
    if (hasActiveModule('flows')) {
      items.push({
        href: '/flows',
        labelKey: 'flows',
        icon: Workflow,
        moduleCode: 'flows',
        group: 'campaigns',
        adminOnly: true,
        beta: true,
      });
    }
    items.push({
      href: '/channels',
      labelKey: 'channels',
      icon: Smartphone,
      group: 'channels',
      adminOnly: true,
    });
    if (hasActiveModule('ai_agents')) {
      items.push({
        href: '/agents',
        labelKey: 'aiAgents',
        icon: Bot,
        moduleCode: 'ai_agents',
        group: 'ai',
        adminOnly: true,
      });
    }
    items.push({
      href: '/settings',
      labelKey: 'settings',
      icon: Settings,
      group: 'settings',
      adminOnly: true,
    });
    items.push({
      href: '/settings/segment',
      labelKey: 'customizeModules',
      icon: SlidersHorizontal,
      group: 'settings',
      adminOnly: true,
    });
  }

  if (canManageMembers) {
    items.push(
      {
        href: '/settings/integrations',
        labelKey: 'integrations',
        icon: PlugZap,
        group: 'settings',
        adminOnly: true,
      },
      {
        href: '/settings/members',
        labelKey: 'members',
        icon: UsersRound,
        group: 'settings',
        adminOnly: true,
      },
      {
        href: '/settings/routing',
        labelKey: 'routing',
        icon: Route,
        group: 'settings',
        adminOnly: true,
      },
    );
  }

  return items;
}

export function getActiveCompanyNavHref(
  pathname: string,
  _tab: string | null,
  items: readonly Pick<CompanyNavItem, 'href'>[],
): string | undefined {
  const exact = items.find(({ href }) => pathname === href);
  if (exact) return exact.href;

  return items.find(({ href }) => {
    if (href === '/admin' || href === '/dashboard' || href === '/settings') return false;
    return pathname.startsWith(`${href}/`);
  })?.href;
}
