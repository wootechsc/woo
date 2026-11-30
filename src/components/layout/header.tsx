'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/hooks/use-auth';
import {
  LogOut,
  Menu,
  PanelLeft,
  Settings as SettingsIcon,
  User,
} from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { ModeToggle } from '@/components/layout/mode-toggle';

const pageTitles: Record<string, string> = {
  '/platform/resellers': 'platformResellers',
  '/platform/licenses': 'platformLicenses',
  '/platform/plans': 'platformPlans',
  '/platform/tenants': 'platformTenants',
  '/platform/audit': 'platformAudit',
  '/platform/emails': 'platformEmails',
  '/platform': 'platformOverview',
  '/reseller': 'reseller',
  '/admin': 'admin',
  '/dashboard': 'dashboard',
  '/inbox': 'inbox',
  '/notifications': 'notifications',
  '/contacts': 'contacts',
  '/pipelines': 'pipelines',
  '/broadcasts': 'broadcasts',
  '/channels': 'channels',
  '/automations': 'automations',
  '/flows': 'flows',
  '/agents': 'aiAgents',
  '/settings/integrations': 'integrations',
  '/settings/segment': 'customizeModules',
  '/settings/members': 'members',
  '/settings/routing': 'routing',
  '/settings/quick-replies': 'quickReplies',
  '/settings': 'settings',
};

function getPageTitleKey(pathname: string): string {
  if (pageTitles[pathname]) return pageTitles[pathname];
  const match = Object.entries(pageTitles).find(([path]) =>
    pathname.startsWith(path)
  );
  return match ? match[1] : 'dashboard';
}

function getHeaderTitle(t: ReturnType<typeof useTranslations>, titleKey: string): string {
  try {
    if (typeof (t as any).has === 'function' && (t as any).has(titleKey)) {
      return t(titleKey);
    }
  } catch {
    // fallback below
  }
  const FALLBACKS: Record<string, string> = {
    flows: 'Funis',
    aiAgents: 'Agentes de IA',
    dashboard: 'Painel',
    inbox: 'Caixa de entrada',
    notifications: 'Notificações',
    contacts: 'Contatos',
    pipelines: 'Pipelines',
    broadcasts: 'Campanhas',
    channels: 'Canais',
    automations: 'Automações',
    integrations: 'Integrações',
    customizeModules: 'Personalizar módulos',
    members: 'Membros da equipe',
    routing: 'Roteamento e SLA',
    quickReplies: 'Respostas rápidas',
    settings: 'Configurações',
  };
  return FALLBACKS[titleKey] || (titleKey === 'dashboard' ? 'Painel' : titleKey);
}

interface HeaderProps {
  /** Wired to the shell's drawer state. Used only on mobile — the
   *  hamburger button is hidden on lg+. */
  onOpenSidebar?: () => void;
  /** Whether the desktop sidebar is currently collapsed */
  isSidebarCollapsed?: boolean;
  /** Callback to toggle desktop sidebar collapse */
  onToggleSidebarCollapse?: () => void;
}

import { useTranslations } from 'next-intl';

export function Header({
  onOpenSidebar,
  isSidebarCollapsed = false,
  onToggleSidebarCollapse,
}: HeaderProps) {
  const t = useTranslations('Header');
  const pathname = usePathname();
  const { profile, signOut } = useAuth();
  const titleKey = getPageTitleKey(pathname);

  const initial =
    profile?.full_name?.charAt(0)?.toUpperCase() ??
    profile?.email?.charAt(0)?.toUpperCase() ??
    'U';

  return (
    <header className="border-border bg-background flex h-14 shrink-0 items-center justify-between gap-3 border-b px-4 lg:px-6">
      <div className="flex min-w-0 items-center gap-2">
        {/* Hamburger — mobile only. 44×44 hit target per Apple HIG. */}
        <button
          type="button"
          onClick={onOpenSidebar}
          aria-label={t('openMenu')}
          className="text-muted-foreground hover:bg-muted hover:text-foreground flex h-10 w-10 items-center justify-center rounded-md transition-colors lg:hidden"
        >
          <Menu className="h-5 w-5" />
        </button>

        {/* Desktop accordion sidebar collapse/expand toggle */}
        {onToggleSidebarCollapse && (
          <button
            type="button"
            onClick={onToggleSidebarCollapse}
            aria-label={
              isSidebarCollapsed
                ? 'Expandir menu lateral'
                : 'Recolher menu lateral'
            }
            title={
              isSidebarCollapsed
                ? 'Expandir menu lateral (estilo sanfona)'
                : 'Recolher menu lateral (estilo sanfona)'
            }
            className="text-muted-foreground hover:bg-muted hover:text-foreground hidden h-9 w-9 items-center justify-center rounded-lg transition-all active:scale-95 lg:flex"
          >
            <PanelLeft
              className={`h-4 w-4 transition-transform ${isSidebarCollapsed ? 'text-primary rotate-180' : ''}`}
            />
          </button>
        )}

        <h1 className="text-foreground truncate text-base font-semibold sm:text-lg">
          {getHeaderTitle(t, titleKey)}
        </h1>
      </div>

      <div className="flex items-center gap-1.5 sm:gap-2">
        <ModeToggle />

        <DropdownMenu>
          <DropdownMenuTrigger
            className="hover:bg-muted/70 focus:bg-muted/70 data-popup-open:bg-muted/70 flex items-center gap-2 rounded-md px-1 py-1 transition-colors focus:outline-none sm:gap-3 sm:pr-3 sm:pl-1"
            aria-label={t('openAccountMenu')}
          >
            <Avatar className="size-8">
              {profile?.avatar_url ? (
                <AvatarImage
                  src={profile.avatar_url}
                  alt={profile.full_name ?? t('defaultAvatar')}
                />
              ) : null}
              <AvatarFallback className="bg-primary/10 text-primary text-sm font-medium">
                {initial}
              </AvatarFallback>
            </Avatar>
            <span className="text-foreground hidden text-sm font-medium sm:inline">
              {profile?.full_name ?? t('defaultUser')}
            </span>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="end"
            sideOffset={6}
            className="bg-popover text-popover-foreground ring-border min-w-56"
          >
            <div className="px-2 py-1.5">
              <p className="text-foreground truncate text-sm font-medium">
                {profile?.full_name ?? t('defaultUser')}
              </p>
              <p className="text-muted-foreground truncate text-xs">
                {profile?.email ?? ''}
              </p>
            </div>
            <DropdownMenuSeparator className="bg-border" />
            <DropdownMenuItem
              render={
                <Link
                  href="/settings?tab=profile"
                  className="text-popover-foreground focus:bg-accent focus:text-accent-foreground"
                />
              }
            >
              <User className="size-4" />
              {t('menuProfile')}
            </DropdownMenuItem>
            <DropdownMenuItem
              render={
                <Link
                  href="/settings?tab=whatsapp"
                  className="text-popover-foreground focus:bg-accent focus:text-accent-foreground"
                />
              }
            >
              <SettingsIcon className="size-4" />
              {t('menuSettings')}
            </DropdownMenuItem>
            <DropdownMenuSeparator className="bg-border" />
            <DropdownMenuItem
              onClick={signOut}
              className="text-popover-foreground focus:bg-accent focus:text-accent-foreground"
            >
              <LogOut className="size-4" />
              {t('menuSignOut')}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}
