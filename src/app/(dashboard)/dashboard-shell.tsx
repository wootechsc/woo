"use client";

import { useCallback, useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { AuthProvider, useAuth } from "@/hooks/use-auth";
import { Sidebar } from "@/components/layout/sidebar";
import { Header } from "@/components/layout/header";
import { AccountAccessAlert } from "@/components/layout/account-access-alert";
import { NicheOnboardingModal } from "@/components/onboarding/niche-onboarding-modal";
import { PresenceHeartbeat } from "@/components/presence/presence-heartbeat";
import { BrowserNotificationsListener } from "@/components/notifications/browser-notifications-listener";
import { BottomNav } from "@/components/layout/bottom-nav";
import { createContext, useContext } from "react";
import { ArrowLeft, KeyRound } from "lucide-react";
import { cn } from "@/lib/utils";

interface MobileNavContextValue {
  hideBottomNav: boolean;
  setHideBottomNav: (hidden: boolean) => void;
}

export const MobileNavContext = createContext<MobileNavContextValue>({
  hideBottomNav: false,
  setHideBottomNav: () => { },
});

export function useMobileNav() {
  return useContext(MobileNavContext);
}

// Auth-gated dashboard shell. Extracted from the layout so the layout
// itself can stay a server component and export metadata (noindex) —
// client components can't export Next's metadata object.

function DashboardShellInner({ children }: { children: React.ReactNode }) {
  const {
    user,
    loading,
    impersonation,
    resellerImpersonation,
    isMegaAdmin,
    exitTenant,
    exitReseller,
    account,
  } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const t = useTranslations("DashboardShell");

  // Mobile bottom navigation visibility control
  const [hideBottomNav, setHideBottomNav] = useState(false);

  // Detect whether we are editing a specific funnel/flow
  const isFlowEditor = pathname.startsWith("/flows/") && pathname !== "/flows";
  const shouldHideBottomNav = hideBottomNav || isFlowEditor;

  // Sidebar drawer state — only used on mobile.
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const closeSidebar = useCallback(() => setSidebarOpen(false), []);

  // Desktop accordion collapse state ("estilo sanfona").
  // Automatically collapsed on the flow builder so the canvas is wide and spacious,
  // allowing easy dragging and dropping of funnels and nodes!
  const [sidebarCollapsed, setSidebarCollapsed] = useState(isFlowEditor);

  const isInbox = pathname === "/inbox";

  useEffect(() => {
    if (isFlowEditor || isInbox) {
      setSidebarCollapsed(true);
    } else {
      setSidebarCollapsed(false);
    }
  }, [isFlowEditor, isInbox]);

  const toggleSidebarCollapse = useCallback(() => {
    setSidebarCollapsed((prev) => !prev);
  }, []);

  useEffect(() => {
    if (!loading && !user) {
      router.push("/login");
    }
  }, [user, loading, router]);

  useEffect(() => {
    if (
      !loading &&
      user &&
      isMegaAdmin &&
      !impersonation.isImpersonating &&
      !resellerImpersonation.isImpersonating &&
      pathname === "/dashboard"
    ) {
      router.replace("/platform");
    }
  }, [impersonation.isImpersonating, isMegaAdmin, loading, pathname, resellerImpersonation.isImpersonating, router, user]);

  if (loading) {
    return (
      <div className="flex h-screen items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-3">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
          <p className="text-sm text-muted-foreground">{t("loading")}</p>
        </div>
      </div>
    );
  }

  if (!user) return null;

  return (
    <MobileNavContext.Provider value={{ hideBottomNav, setHideBottomNav }}>
      <div className="flex h-[100svh] overflow-hidden bg-background">
        {/* Reports this tab's online/away presence once we know a user is
            signed in. Headless — renders nothing. */}
        <PresenceHeartbeat />
        {/* Desktop alerts for new customer messages (opt-in via Settings →
            Your profile). Headless — renders nothing. */}
        <BrowserNotificationsListener />
        <Sidebar
          open={sidebarOpen}
          onClose={closeSidebar}
          collapsed={sidebarCollapsed}
          onToggleCollapse={toggleSidebarCollapse}
        />
        <div className="flex flex-1 flex-col overflow-hidden">
          {impersonation.isImpersonating ? (
            <div className="bg-gradient-to-r from-amber-500 to-amber-600 text-amber-950 font-medium px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-xs shadow-xs z-30 shrink-0 border-b border-amber-600/30">
              <div className="flex items-center gap-2">
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-amber-950/20 text-amber-950">
                  <KeyRound className="h-3.5 w-3.5" />
                </span>
                <span>
                  Acesso Administrativo Ativo: você está na conta de <strong>{impersonation.targetAccountName || account?.name}</strong>
                </span>
              </div>
              <button
                type="button"
                onClick={exitTenant}
                className="inline-flex items-center gap-1.5 h-6 px-2.5 rounded-md text-xs bg-amber-950 text-amber-100 hover:bg-black hover:text-white transition-all font-semibold cursor-pointer shadow-xs"
              >
                <ArrowLeft className="h-3 w-3" />
                <span>Voltar para Gestão</span>
              </button>
            </div>
          ) : resellerImpersonation.isImpersonating ? (
            <div className="bg-gradient-to-r from-amber-500 to-amber-600 text-amber-950 font-medium px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-xs shadow-xs z-30 shrink-0 border-b border-amber-600/30">
              <div className="flex items-center gap-2">
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-amber-950/20 text-amber-950">
                  <KeyRound className="h-3.5 w-3.5" />
                </span>
                <span>
                  Acesso Administrativo Ativo: você está no portal da revenda <strong>{resellerImpersonation.targetResellerName}</strong>
                </span>
              </div>
              <button
                type="button"
                onClick={exitReseller}
                className="inline-flex items-center gap-1.5 h-6 px-2.5 rounded-md text-xs bg-amber-950 text-amber-100 hover:bg-black hover:text-white transition-all font-semibold cursor-pointer shadow-xs"
              >
                <ArrowLeft className="h-3 w-3" />
                <span>Voltar para Plataforma</span>
              </button>
            </div>
          ) : null}
          <Header
            onOpenSidebar={() => setSidebarOpen(true)}
            isSidebarCollapsed={sidebarCollapsed}
            onToggleSidebarCollapse={toggleSidebarCollapse}
          />
          {/* Thinner horizontal padding on mobile; full width/height when inside the flow editor */}
          <main
            className={cn(
              "flex-1",
              isFlowEditor
                ? "p-0 overflow-hidden flex flex-col"
                : cn(
                  "overflow-y-auto p-3 sm:p-6",
                  !shouldHideBottomNav && "pb-20 lg:pb-6"
                )
            )}
          >
            {/* Above every page: writes are being rejected and here's why.
                Renders nothing unless the account/role failed to resolve. */}
            <AccountAccessAlert />
            <NicheOnboardingModal />
            {children}
          </main>
        </div>

        {/* Mobile bottom navigation bar */}
        <BottomNav
          onOpenMenu={() => setSidebarOpen(true)}
          hidden={shouldHideBottomNav}
        />
      </div>
    </MobileNavContext.Provider>
  );
}

export function DashboardShell({ children }: { children: React.ReactNode }) {
  return (
    <AuthProvider>
      <DashboardShellInner>{children}</DashboardShellInner>
    </AuthProvider>
  );
}
