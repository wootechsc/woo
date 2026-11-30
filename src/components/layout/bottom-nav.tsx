"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  MessageSquare,
  GitBranch,
  ClipboardList,
  Radio,
  Users,
  Menu,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useTotalUnread } from "@/hooks/use-total-unread";
import { useAuth } from "@/hooks/use-auth";

interface BottomNavProps {
  onOpenMenu: () => void;
  hidden?: boolean;
}

export function BottomNav({ onOpenMenu, hidden = false }: BottomNavProps) {
  const pathname = usePathname();
  const totalUnread = useTotalUnread();
  const { hasActiveModule, canManageMembers, canEditSettings } = useAuth();

  if (hidden) return null;

  type NavEntry = {
    href: string;
    label: string;
    icon: typeof MessageSquare;
    isActive: boolean;
    badge?: number | null;
  };

  const navItems: NavEntry[] = [
    {
      href: "/inbox",
      label: "Conversas",
      icon: MessageSquare,
      badge: totalUnread > 0 ? totalUnread : null,
      isActive: pathname.startsWith("/inbox"),
    },
  ];

  if (hasActiveModule("crm")) {
    navItems.push({
      href: "/pipelines",
      label: "Funil CRM",
      icon: GitBranch,
      isActive: pathname.startsWith("/pipelines"),
    });
  }

  if (hasActiveModule("tasks")) {
    navItems.push({
      href: "/tasks",
      label: "Tarefas",
      icon: ClipboardList,
      isActive: pathname.startsWith("/tasks"),
    });
  } else {
    navItems.push({
      href: "/contacts",
      label: "Contatos",
      icon: Users,
      isActive: pathname.startsWith("/contacts"),
    });
  }

  if (canManageMembers || canEditSettings) {
    navItems.push({
      href: "/channels",
      label: "Canais",
      icon: Radio,
      isActive: pathname.startsWith("/channels"),
    });
  }

  return (
    <nav
      aria-label="Navegação inferior mobile"
      className="safe-area-bottom fixed bottom-0 left-0 right-0 z-40 flex min-h-16 items-center justify-around border-t border-border/80 bg-background/95 px-2 shadow-lg backdrop-blur-md lg:hidden"
    >
      {navItems.map((item) => {
        const Icon = item.icon;
        const hasBadge = typeof item.badge === "number" && item.badge > 0;
        return (
          <Link
            key={item.href}
            href={item.href}
            className={cn(
              "relative flex flex-1 flex-col items-center justify-center py-1 transition-colors min-w-[56px] min-h-[44px]",
              item.isActive
                ? "text-[#FF6A00] font-semibold"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            <div className="relative">
              <Icon className="h-5 w-5" />
              {hasBadge && (
                <span className="absolute -top-1.5 -right-2.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#FF6A00] px-1 text-[10px] font-bold text-white shadow-xs">
                  {item.badge! > 99 ? "99+" : item.badge}
                </span>
              )}
            </div>
            <span className="mt-1 text-[11px] leading-tight truncate">
              {item.label}
            </span>
            {item.isActive && (
              <span className="absolute bottom-0 h-0.5 w-6 rounded-full bg-[#FF6A00]" />
            )}
          </Link>
        );
      })}

      {/* Menu / Drawer trigger for remaining items (Settings, AI, Automations, etc.) */}
      <button
        type="button"
        onClick={onOpenMenu}
        aria-label="Abrir menu completo"
        className="relative flex flex-1 flex-col items-center justify-center py-1 text-muted-foreground transition-colors hover:text-foreground min-w-[56px] min-h-[44px]"
      >
        <Menu className="h-5 w-5" />
        <span className="mt-1 text-[11px] leading-tight truncate">Mais</span>
      </button>
    </nav>
  );
}
