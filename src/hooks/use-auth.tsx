"use client";

import {
  createContext,
  useContext,
  useEffect,
  useState,
  useCallback,
  useMemo,
  useRef,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import type { User } from "@supabase/supabase-js";
import { DEFAULT_CURRENCY } from "@/lib/currency";
import {
  canEditSettings as canEditSettingsFor,
  canManageMembers as canManageMembersFor,
  canSendMessages as canSendMessagesFor,
  isAccountRole,
  type AccountRole,
} from "@/lib/auth/roles";
import {
  isMockMode,
  disableMockMode,
  MOCK_ADMIN_USER,
  MOCK_ADMIN_PROFILE,
  MOCK_ADMIN_ACCOUNT,
} from "@/lib/mock/mock-data";
import {
  resolveUserLevel,
  resolveUserLandingRoute,
  type ActiveContext,
  type UserLevel,
} from "@/lib/auth/routing";
import {
  DEFAULT_MODULE_CATALOG,
  type EffectiveAccountModule,
  type ModuleCode,
} from "@/lib/saas/modules";
import {
  getDefaultModulesForSegment,
  isSegmentId,
  resolveSegment,
  type SegmentId,
} from "@/lib/segments";

interface Profile {
  id: string;
  full_name: string | null;
  email: string;
  avatar_url: string | null;
  role: string | null;
  /**
   * Opted-in beta feature keys for this account. No current feature
   * reads this — Flows was the last user and went to soft-GA in PR
   * #134 — but the column survives for future beta gates.
   */
  beta_features: string[];
  account_id: string | null;
  account_role: AccountRole | null;
}

interface AccountSummary {
  id: string;
  name: string;
  /** Default deal currency (ISO-4217). NOT NULL DEFAULT 'USD' in the
   *  DB (migration 021); narrowed to DEFAULT_CURRENCY when absent. */
  default_currency: string;
  segment: SegmentId | null;
  onboarding_completed_at: string | null;
}

/**
 * Whether we managed to establish what this user may do.
 *
 * `unlinked` and `error` are the states worth surfacing: every RLS
 * policy checks `is_account_member(account_id, …)` and every `useCan`
 * gate returns false without a role, so in both the app silently
 * becomes read-only — the whole UI renders, and nothing saves. That is
 * indistinguishable from a bug unless we say so (issue #471).
 */
export type AccountStatus =
  /** Profile row still in flight. */
  | "loading"
  /** Account + role resolved; normal operation. */
  | "ready"
  /** Signed in, but no profile row / no account / no role on it. */
  | "unlinked"
  /** The profile lookup itself failed after retrying. */
  | "error";

interface AuthContextValue {
  user: User | null;
  profile: Profile | null;
  /**
   * Session-level loading. Flips to false as soon as we know whether
   * a user is signed in, *without* waiting for the profile row. Use
   * this for chrome (sidebar / header) that can render with just the
   * user object.
   */
  loading: boolean;
  /**
   * Profile-row loading. Stays true until `fetchProfile` settles
   * (success, missing row, or error). Code that branches on
   * `profile.beta_features` MUST gate on this — otherwise it sees the
   * `{ loading: false, profile: null }` window during initial load
   * and may take the "not opted in" branch incorrectly.
   */
  profileLoading: boolean;
  signOut: () => Promise<void>;
  /** Re-fetch the current user's profile row — call after a save from
   *  the settings form so header/sidebar reflect the change without a
   *  full page reload. */
  refreshProfile: () => Promise<void>;

  // ----------------------------------------------------------
  // Account-scoped context (added by the account-sharing series)
  //
  // All of these are nullable until `profileLoading` is false.
  // After the profile resolves they're guaranteed to be set,
  // because migration 017 made `account_id` / `account_role`
  // NOT NULL on `profiles`.
  // ----------------------------------------------------------

  /**
   * Outcome of resolving this user's account + role. Anything other
   * than `ready` means writes will be rejected — render
   * `<AccountAccessAlert />` (already mounted in the dashboard shell)
   * rather than letting the user discover it one failed save at a time.
   */
  accountStatus: AccountStatus;
  /** Underlying message when `accountStatus` is 'error' / 'unlinked'. */
  accountStatusDetail: string | null;
  /** Account id the current user belongs to. Null while loading. */
  accountId: string | null;
  /** Role within that account. Null while loading. */
  accountRole: AccountRole | null;
  /** Lightweight account meta — id + name + default_currency. Null while loading. */
  account: AccountSummary | null;
  /** Light-weight niche segment resolved for the active account. */
  accountSegment: SegmentId;
  /** True when a newly created account has not picked/confirmed a niche yet. */
  needsNicheOnboarding: boolean;
  /** Effective modules (plan entitlement + account niche/manual state). */
  accountModules: EffectiveAccountModule[];
  /** True while `/api/account/modules` is in flight. */
  modulesLoading: boolean;
  /** Returns true when the module is active for the current account. */
  hasActiveModule: (code: ModuleCode) => boolean;
  /** Returns detailed entitlement/activation state for a module. */
  getModuleState: (code: ModuleCode) => EffectiveAccountModule | null;
  /** Re-fetch account modules after niche or toggle changes. */
  refreshModules: () => Promise<void>;
  /** Account default deal currency. Falls back to DEFAULT_CURRENCY
   *  while loading or when no account is resolved, so callers can use
   *  it unconditionally. */
  defaultCurrency: string;
  /** True if `accountRole === 'owner'`. */
  isOwner: boolean;
  /** True if `accountRole === 'admin'` (does NOT include owner — use canManageMembers for "admin or above"). */
  isAdmin: boolean;
  /** True if `accountRole === 'agent'`. */
  isAgent: boolean;
  /** True if `accountRole === 'viewer'`. */
  isViewer: boolean;
  /** True if the caller can manage members (admin+). */
  canManageMembers: boolean;
  /** True if the caller can edit account-wide settings (admin+). */
  canEditSettings: boolean;
  /** True if the caller can send messages and edit operational data (agent+). */
  canSendMessages: boolean;
  /** True if the caller has global platform administrative rights (mega_admin). */
  isMegaAdmin: boolean;
  /** True if the caller is a partner reseller administrator (super_admin). */
  isSuperAdmin: boolean;
  /** Reseller organization details if member of a reseller. */
  reseller: { id: string; name: string; role: string } | null;
  /** Currently active operational view context. */
  activeContext: ActiveContext;
  /** Switch active operational view context. */
  switchContext: (context: ActiveContext) => void;
  /** Architectural tier of user in the 4-tier model. */
  userLevel: UserLevel;
  /** Designated landing route based on level and context. */
  landingRoute: string;
  /** Impersonation / tenant access state. */
  impersonation: ImpersonationState;
  /** Reseller impersonation state (Mega Admin entering a reseller portal). */
  resellerImpersonation: ResellerImpersonationState;
  /** Enter a client/tenant account as administrator. */
  enterTenant: (targetAccountId: string, targetAccountName: string) => Promise<void>;
  /** Exit client account and return to management (Platform or Reseller). */
  exitTenant: () => Promise<void>;
  /** Enter a reseller organization portal as Mega Admin for support. */
  enterReseller: (targetResellerId: string, targetResellerName: string) => Promise<void>;
  /** Exit reseller portal and return to Platform management. */
  exitReseller: () => Promise<void>;
}

export interface ImpersonationState {
  isImpersonating: boolean;
  originalAccountId: string | null;
  originalAccountRole: string | null;
  originalContext: ActiveContext;
  targetAccountId: string | null;
  targetAccountName: string | null;
}

export interface ResellerImpersonationState {
  isImpersonating: boolean;
  targetResellerId: string | null;
  targetResellerName: string | null;
}

const AuthContext = createContext<AuthContextValue | null>(null);

/** Attempts at the profile lookup, including the first. */
const PROFILE_FETCH_ATTEMPTS = 2;
const PROFILE_FETCH_RETRY_MS = 1500;

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Shape of the `profiles` select below. */
interface ProfileRow {
  id: string;
  full_name: string | null;
  email: string;
  avatar_url: string | null;
  role: string | null;
  beta_features: string[] | null;
  account_id: string | null;
  account_role: string | null;
}

/**
 * AuthProvider — wrap this around the dashboard layout.
 * Makes ONE getSession() call for the whole tree instead of one per
 * component, avoiding internal lock contention in the Supabase client.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [account, setAccount] = useState<AccountSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [isMegaAdmin, setIsMegaAdmin] = useState(false);
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [reseller, setReseller] = useState<{ id: string; name: string; role: string } | null>(null);
  const [activeContext, setActiveContextState] = useState<ActiveContext>("company");
  const [impersonation, setImpersonation] = useState<ImpersonationState>(() => {
    if (typeof window !== "undefined") {
      try {
        const stored = localStorage.getItem("woodesk_impersonation");
        if (stored) {
          const parsed = JSON.parse(stored);
          if (parsed?.targetAccountId) {
            return {
              isImpersonating: true,
              originalAccountId: parsed.originalAccountId || null,
              originalAccountRole: parsed.originalAccountRole || null,
              originalContext: parsed.originalContext || "platform",
              targetAccountId: parsed.targetAccountId,
              targetAccountName: parsed.targetAccountName || "Cliente",
            };
          }
        }
      } catch { }
    }
    return {
      isImpersonating: false,
      originalAccountId: null,
      originalAccountRole: null,
      originalContext: "platform",
      targetAccountId: null,
      targetAccountName: null,
    };
  });
  const [resellerImpersonation, setResellerImpersonation] = useState<ResellerImpersonationState>(() => {
    if (typeof window !== "undefined") {
      try {
        const stored = localStorage.getItem("woodesk_reseller_impersonation");
        if (stored) {
          const parsed = JSON.parse(stored);
          if (parsed?.targetResellerId) {
            return {
              isImpersonating: true,
              targetResellerId: parsed.targetResellerId,
              targetResellerName: parsed.targetResellerName || "Revenda",
            };
          }
        }
      } catch { }
    }
    return {
      isImpersonating: false,
      targetResellerId: null,
      targetResellerName: null,
    };
  });
  // Why the account/role couldn't be established, when it couldn't.
  // Null on the happy path.
  const [statusDetail, setStatusDetail] = useState<string | null>(null);
  // Tracked separately from `loading`. The session settles fast (one
  // local cookie read); the profile fetch crosses the network and
  // settles later. Callers that gate on `profile.*` need to know which
  // window they're in — see the type doc above.
  const [profileLoading, setProfileLoading] = useState(true);
  const [accountModules, setAccountModules] = useState<EffectiveAccountModule[]>([]);
  const [modulesLoading, setModulesLoading] = useState(true);
  const [apiSegment, setApiSegment] = useState<SegmentId | null>(null);
  const [apiOnboardingCompleted, setApiOnboardingCompleted] = useState<boolean | null>(null);

  const switchContext = useCallback((newContext: ActiveContext) => {
    setActiveContextState(newContext);
    if (typeof window !== "undefined") {
      try {
        localStorage.setItem("woodesk_active_context", newContext);
      } catch { }
    }
  }, []);

  const loadAccountModules = useCallback(async (targetAccountId: string | null) => {
    if (!targetAccountId) {
      setAccountModules([]);
      setModulesLoading(false);
      return;
    }

    if (isMockMode()) {
      const mockDefaultSet = new Set(getDefaultModulesForSegment(MOCK_ADMIN_ACCOUNT.segment));
      setAccountModules(
        DEFAULT_MODULE_CATALOG.map((meta) => {
          const enabled = meta.isCore || mockDefaultSet.has(meta.code);
          return {
            code: meta.code,
            name: meta.name,
            description: meta.description,
            category: meta.category,
            isCore: meta.isCore,
            entitledByPlan: true,
            enabledByAccount: enabled,
            effectiveEnabled: enabled,
            source: meta.isCore ? "core" : "preset",
          };
        }),
      );
      setApiSegment(MOCK_ADMIN_ACCOUNT.segment);
      setApiOnboardingCompleted(true);
      setModulesLoading(false);
      return;
    }

    setModulesLoading(true);
    try {
      const res = await fetch("/api/account/modules", { cache: "no-store" });
      if (res.ok) {
        const data = (await res.json()) as {
          segment?: string;
          onboardingCompleted?: boolean;
          modules?: EffectiveAccountModule[];
        };
        if (Array.isArray(data.modules)) {
          setAccountModules(data.modules);
        }
        if (isSegmentId(data.segment)) {
          setApiSegment(data.segment);
        }
        if (typeof data.onboardingCompleted === "boolean") {
          setApiOnboardingCompleted(data.onboardingCompleted);
        }
      }
    } catch (err) {
      console.warn("[AuthProvider] loadAccountModules warning:", err);
    } finally {
      setModulesLoading(false);
    }
  }, []);
  // Tracks the user ID we've successfully initiated/completed fetching
  // a profile for. This prevents redundant re-fetches and toggling
  // profileLoading back to true on window focus events/token refresh.
  const lastFetchedUserIdRef = useRef<string | null>(null);

  // Shared across init, auth-state-change listener, and the exposed
  // refreshProfile() callback. Reads the current session's user id and
  // pulls the matching profile row along with its account summary.
  const fetchProfile = useCallback(async (userId: string) => {
    const supabase = createClient();
    setProfileLoading(true);
    setStatusDetail(null);
    lastFetchedUserIdRef.current = userId;
    try {
      let data: ProfileRow | null = null;
      for (let attempt = 1; ; attempt++) {
        const result = await supabase
          .from("profiles")
          .select(
            "id, full_name, email, avatar_url, role, beta_features, account_id, account_role",
          )
          .eq("user_id", userId)
          .maybeSingle();

        if (!result.error) {
          data = result.data;
          break;
        }

        const error = result.error;
        console.error("[AuthProvider] fetchProfile error:", {
          message: error.message,
          details: error.details,
          hint: error.hint,
          code: error.code,
        });
        // One hiccup here used to lock the session read-only for good:
        // the profile stayed null, so every `useCan` gate answered
        // false and no page offered a way to recover (issue #471).
        // Retry, then hand the reason to the UI.
        if (attempt < PROFILE_FETCH_ATTEMPTS) {
          await sleep(PROFILE_FETCH_RETRY_MS);
          continue;
        }
        lastFetchedUserIdRef.current = null;
        setStatusDetail(error.message);
        return;
      }

      if (data) {
        // Load the account with a plain lookup by id instead of an
        // embedded FK join. The embed (`account:accounts!inner(...)`)
        // forces PostgREST to resolve the profiles.account_id →
        // accounts.id relationship from its schema cache; a stale cache
        // (common right after a migration adds the FK) makes it fail
        // hard with PGRST200 and blanks the whole profile — the user
        // then loses account context everywhere (issue #294). A point
        // lookup by id needs no relationship inference, so the profile
        // (with account_id / account_role) still resolves even if the
        // account name lookup itself can't.
        let accountRow: AccountSummary | null = null;
        if (data.account_id) {
          let accountRes = await supabase
            .from("accounts")
            // default_currency added in migration 021; segment in 047;
            // onboarding_completed_at in 108. Fall back cleanly on older schemas.
            .select("id, name, default_currency, segment, onboarding_completed_at")
            .eq("id", data.account_id)
            .maybeSingle();

          if (accountRes.error) {
            accountRes = (await supabase
              .from("accounts")
              .select("id, name, default_currency")
              .eq("id", data.account_id)
              .maybeSingle()) as typeof accountRes;
          }

          if (accountRes.error) {
            console.error("[AuthProvider] fetchAccount error:", {
              message: accountRes.error.message,
              details: accountRes.error.details,
              hint: accountRes.error.hint,
              code: accountRes.error.code,
            });
          } else if (accountRes.data) {
            const acc = accountRes.data as {
              id: string;
              name: string;
              default_currency?: string | null;
              segment?: string | null;
              onboarding_completed_at?: string | null;
            };
            accountRow = {
              id: acc.id,
              name: acc.name,
              default_currency: acc.default_currency ?? DEFAULT_CURRENCY,
              segment: isSegmentId(acc.segment) ? acc.segment : null,
              onboarding_completed_at:
                acc.onboarding_completed_at !== undefined
                  ? acc.onboarding_completed_at
                  : "legacy",
            };
          }
        }

        // Narrow the DB enum into our AccountRole union. The DB
        // constraint should make this unconditional, but a future
        // migration that broadens the enum without updating TS would
        // otherwise crash here — fall back to null and let UI gates
        // treat the caller as least-privileged.
        const accountRole = isAccountRole(data.account_role)
          ? data.account_role
          : null;

        setProfile({
          id: data.id,
          full_name: data.full_name,
          email: data.email,
          avatar_url: data.avatar_url,
          role: data.role,
          // `beta_features` is `NOT NULL DEFAULT ARRAY[]` in the DB, but
          // narrow defensively in case the column hasn't been migrated yet
          // (older deployments running 011 lazily) — `null` reads as no
          // opt-ins, which is the safe default for any future beta gate.
          beta_features: data.beta_features ?? [],
          account_id: data.account_id ?? null,
          account_role: accountRole,
        });
        setAccount(accountRow);
        void loadAccountModules(accountRow?.id ?? data.account_id ?? null);

        try {
          const isWhitelabelStack =
            process.env.NEXT_PUBLIC_APP_MODE === 'whitelabel' ||
            Boolean(process.env.NEXT_PUBLIC_RESELLER_ID);

          const { data: platMember } = await supabase
            .from("platform_members")
            .select("role")
            .eq("user_id", userId)
            .maybeSingle();
          // Na stack White-Label, Mega Admin é estritamente bloqueado (sempre false)
          const mega = !isWhitelabelStack && platMember?.role === "mega_admin";
          setIsMegaAdmin(mega);

          const { data: resMember } = await supabase
            .from("reseller_members")
            .select("role, reseller_id, resellers(id, name)")
            .eq("user_id", userId)
            .maybeSingle();
          let storedResellerImp: { targetResellerId?: string; targetResellerName?: string } | null = null;
          if (typeof window !== "undefined") {
            try {
              const raw = localStorage.getItem("woodesk_reseller_impersonation");
              if (raw) storedResellerImp = JSON.parse(raw);
            } catch { }
          }

          let superAdm = resMember?.role === "super_admin";

          // Em stack White-Label, administradores da conta operam como Super Admin da revenda
          if (isWhitelabelStack && !superAdm) {
            if (accountRole === "owner" || accountRole === "admin") {
              superAdm = true;
            }
          }

          const hasResellerImpersonation = Boolean(mega && storedResellerImp?.targetResellerId);
          if (hasResellerImpersonation) {
            superAdm = true;
          }

          setIsSuperAdmin(superAdm);
          if (hasResellerImpersonation && storedResellerImp?.targetResellerId) {
            setReseller({
              id: storedResellerImp.targetResellerId,
              name: storedResellerImp.targetResellerName || "Revenda Parceira",
              role: "super_admin",
            });
          } else if (resMember) {
            const rData = resMember.resellers as unknown as { id?: string; name?: string } | Array<{ id?: string; name?: string }> | null;
            const rObj = Array.isArray(rData) ? rData[0] : rData;
            setReseller({
              id: resMember.reseller_id,
              name: rObj?.name ?? "Revenda Parceira",
              role: resMember.role,
            });
          } else if (isWhitelabelStack && superAdm) {
            const envResellerId = process.env.NEXT_PUBLIC_RESELLER_ID || "whitelabel-reseller";
            setReseller({
              id: envResellerId,
              name: process.env.NEXT_PUBLIC_BRAND_NAME || "Revenda White-Label",
              role: "super_admin",
            });
          }

          const hasImpersonation = typeof window !== "undefined" && Boolean(localStorage.getItem("woodesk_impersonation"));
          const savedContext = typeof window !== "undefined" ? localStorage.getItem("woodesk_active_context") as ActiveContext | null : null;
          if (hasImpersonation) {
            setActiveContextState("company");
          } else if (hasResellerImpersonation) {
            setActiveContextState("reseller");
          } else if (mega) {
            setActiveContextState("platform");
          } else if (superAdm) {
            setActiveContextState("reseller");
          } else if (savedContext && (savedContext === "platform" || savedContext === "reseller" || savedContext === "company")) {
            if (isWhitelabelStack && savedContext === "platform") {
              setActiveContextState("reseller");
            } else {
              setActiveContextState(savedContext);
            }
          } else {
            setActiveContextState("company");
          }
        } catch (memErr) {
          console.warn("[AuthProvider] platform/reseller lookup warning:", memErr);
        }

        if (!data.account_id || !accountRole) {
          // The row exists but carries no tenancy. Migration 017 made
          // both columns NOT NULL for new signups, so this is a user
          // whose bootstrap didn't complete (handle_new_user swallows a
          // failure as a WARNING) or one predating that migration.
          // Every insert and update they attempt will be denied by RLS.
          setStatusDetail(
            `profile ${data.id} has no ${!data.account_id ? "account_id" : "account_role"}`,
          );
        }
      } else {
        lastFetchedUserIdRef.current = null;
        setStatusDetail("no profiles row for the signed-in user");
      }
    } catch (err) {
      console.error("[AuthProvider] fetchProfile threw:", err);
      lastFetchedUserIdRef.current = null;
      setStatusDetail(err instanceof Error ? err.message : "profile fetch failed");
    } finally {
      setProfileLoading(false);
    }
  }, [loadAccountModules]);

  useEffect(() => {
    const supabase = createClient();
    let mounted = true;

    const safetyTimer = setTimeout(() => {
      if (mounted) {
        console.warn("[AuthProvider] getSession() timed out after 3s");
        setLoading(false);
        setProfileLoading(false);
      }
    }, 3000);

    const init = async () => {
      try {
        if (isMockMode()) {
          if (!mounted) return;
          setUser(MOCK_ADMIN_USER);
          setProfile(MOCK_ADMIN_PROFILE);
          setAccount(MOCK_ADMIN_ACCOUNT);
          void loadAccountModules(MOCK_ADMIN_ACCOUNT.id);
          const isWhitelabel =
            process.env.NEXT_PUBLIC_APP_MODE === "whitelabel" ||
            Boolean(process.env.NEXT_PUBLIC_RESELLER_ID);
          setIsMegaAdmin(!isWhitelabel);
          setIsSuperAdmin(true);
          setReseller({
            id: "mock-reseller",
            name: "Wootech Parceiro Alpha",
            role: "super_admin",
          });
          const savedCtx =
            typeof window !== "undefined"
              ? (localStorage.getItem("woodesk_active_context") as ActiveContext | null)
              : null;
          setActiveContextState(
            savedCtx === "platform" && isWhitelabel
              ? "reseller"
              : savedCtx ?? (isWhitelabel ? "reseller" : "platform")
          );
          setLoading(false);
          setProfileLoading(false);
          clearTimeout(safetyTimer);
          return;
        }

        const {
          data: { session },
          error,
        } = await supabase.auth.getSession();

        if (error) console.error("[AuthProvider] getSession error:", error.message);

        if (!mounted) return;
        const currentUser = session?.user ?? null;
        setUser(currentUser);

        if (currentUser) {
          // Don't block session loading on profile fetch — chrome
          // (header, sidebar) can render from the user object alone,
          // profile enriches async. Callers that need to branch on
          // profile data gate on `profileLoading` instead.
          fetchProfile(currentUser.id);
        } else {
          // No user → no profile to load. Flip profileLoading off so
          // pages that gate on it don't wait forever on the logged-out
          // path (the route guard or redirect should fire instead).
          setProfileLoading(false);
          setModulesLoading(false);
        }
      } catch (err) {
        console.error("[AuthProvider] init threw:", err);
      } finally {
        if (mounted) setLoading(false);
        clearTimeout(safetyTimer);
      }
    };

    init();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!mounted) return;
      if (isMockMode()) return;
      const currentUser = session?.user ?? null;
      setUser(currentUser);

      if (currentUser) {
        if (currentUser.id !== lastFetchedUserIdRef.current) {
          fetchProfile(currentUser.id);
        }
      } else {
        lastFetchedUserIdRef.current = null;
        setProfile(null);
        setAccount(null);
        setAccountModules([]);
        setApiSegment(null);
        setApiOnboardingCompleted(null);
        setModulesLoading(false);
        setIsMegaAdmin(false);
        setIsSuperAdmin(false);
        setReseller(null);
        setActiveContextState("company");
        setProfileLoading(false);
      }

      setLoading(false);
    });

    return () => {
      mounted = false;
      clearTimeout(safetyTimer);
      subscription.unsubscribe();
    };
  }, [fetchProfile, loadAccountModules]);

  const signOut = useCallback(async () => {
    disableMockMode();
    const supabase = createClient();
    let origAccountId = impersonation.isImpersonating ? impersonation.originalAccountId : null;
    let origAccountRole = impersonation.originalAccountRole || "owner";
    if (!origAccountId && typeof window !== "undefined") {
      try {
        const stored = localStorage.getItem("woodesk_impersonation");
        if (stored) {
          const parsed = JSON.parse(stored) as {
            originalAccountId?: string | null;
            originalAccountRole?: string | null;
          };
          if (parsed?.originalAccountId) {
            origAccountId = parsed.originalAccountId;
            origAccountRole = parsed.originalAccountRole || "owner";
          }
        }
      } catch { }
    }
    if (origAccountId) {
      try {
        await fetch("/api/account/impersonate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "exit",
            originalAccountId: origAccountId,
            originalAccountRole: origAccountRole,
          }),
        });
      } catch { }
    }
    try {
      await fetch("/api/account/impersonate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "exit_reseller" }),
      });
    } catch { }
    try {
      await supabase.auth.signOut();
    } catch {
      // Ignore Supabase network errors in mock mode
    }
    if (typeof window !== "undefined") {
      try {
        localStorage.removeItem("woodesk_impersonation");
        localStorage.removeItem("woodesk_reseller_impersonation");
        localStorage.removeItem("woodesk_active_context");
      } catch { }
    }
    setUser(null);
    setProfile(null);
    setAccount(null);
    setAccountModules([]);
    setApiSegment(null);
    setApiOnboardingCompleted(null);
    setModulesLoading(false);
    setIsMegaAdmin(false);
    setIsSuperAdmin(false);
    setReseller(null);
    setActiveContextState("company");
    window.location.href = "/login";
  }, [
    impersonation.isImpersonating,
    impersonation.originalAccountId,
    impersonation.originalAccountRole,
  ]);

  const refreshModules = useCallback(async () => {
    await loadAccountModules(account?.id ?? profile?.account_id ?? null);
  }, [account?.id, profile?.account_id, loadAccountModules]);

  const hasActiveModule = useCallback(
    (code: ModuleCode): boolean => {
      if (modulesLoading || accountModules.length === 0) return true;
      const found = accountModules.find((m) => m.code === code);
      return found ? found.effectiveEnabled : true;
    },
    [modulesLoading, accountModules],
  );

  const getModuleState = useCallback(
    (code: ModuleCode): EffectiveAccountModule | null => {
      return accountModules.find((m) => m.code === code) ?? null;
    },
    [accountModules],
  );

  const accountSegment = useMemo<SegmentId>(() => {
    return resolveSegment(apiSegment ?? account?.segment ?? null).id;
  }, [apiSegment, account?.segment]);

  const refreshProfile = useCallback(async () => {
    if (isMockMode()) return;
    if (!user?.id) return;
    await fetchProfile(user.id);
  }, [user?.id, fetchProfile]);

  // Derive the role booleans once per profile change rather than on
  // every consumer render. Cheap regardless, but the memo also gives
  // each derived value a stable identity for React.memo / useEffect
  // dependencies downstream.
  const derived = useMemo(() => {
    const role = profile?.account_role ?? null;
    return {
      accountRole: role,
      accountId: profile?.account_id ?? null,
      isOwner: role === "owner",
      isAdmin: role === "admin",
      isAgent: role === "agent",
      isViewer: role === "viewer",
      canManageMembers: role ? canManageMembersFor(role) : false,
      canEditSettings: role ? canEditSettingsFor(role) : false,
      canSendMessages: role ? canSendMessagesFor(role) : false,
    };
  }, [profile?.account_role, profile?.account_id]);

  const userLevel = useMemo(() => {
    return resolveUserLevel({
      isMegaAdmin,
      isSuperAdmin,
      accountRole: derived.accountRole,
      activeContext,
    });
  }, [isMegaAdmin, isSuperAdmin, derived.accountRole, activeContext]);

  const landingRoute = useMemo(() => {
    return resolveUserLandingRoute({
      isMegaAdmin,
      isSuperAdmin,
      accountRole: derived.accountRole,
      activeContext,
    });
  }, [isMegaAdmin, isSuperAdmin, derived.accountRole, activeContext]);

  const enterTenant = useCallback(
    async (targetAccountId: string, targetAccountName: string) => {
      try {
        const res = await fetch("/api/account/impersonate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "enter", targetAccountId }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || "Não foi possível acessar a conta do cliente.");
        }

        const origContext: ActiveContext = resellerImpersonation.isImpersonating
          ? "reseller"
          : isMegaAdmin
            ? "platform"
            : "reseller";
        const preservedOrigAccountId =
          impersonation.isImpersonating && impersonation.originalAccountId
            ? impersonation.originalAccountId
            : data.originalAccountId || account?.id || null;
        const preservedOrigRole =
          impersonation.isImpersonating && impersonation.originalAccountRole
            ? impersonation.originalAccountRole
            : data.originalAccountRole || profile?.account_role || "owner";

        const impState: ImpersonationState = {
          isImpersonating: true,
          originalAccountId: preservedOrigAccountId,
          originalAccountRole: preservedOrigRole,
          originalContext: origContext,
          targetAccountId,
          targetAccountName: data.targetAccount?.name || targetAccountName,
        };

        setImpersonation(impState);
        if (typeof window !== "undefined") {
          try {
            localStorage.setItem("woodesk_impersonation", JSON.stringify(impState));
            localStorage.setItem("woodesk_active_context", "company");
          } catch { }
          window.location.assign("/dashboard");
          return;
        }
        setActiveContextState("company");

        if (user) {
          lastFetchedUserIdRef.current = null;
          await fetchProfile(user.id);
        }

        router.push("/dashboard");
      } catch (err) {
        console.error("[AuthProvider] enterTenant error:", err);
        throw err;
      }
    },
    [
      account?.id,
      profile?.account_role,
      isMegaAdmin,
      resellerImpersonation.isImpersonating,
      impersonation.isImpersonating,
      impersonation.originalAccountId,
      impersonation.originalAccountRole,
      user,
      fetchProfile,
      router,
    ]
  );

  const exitTenant = useCallback(async () => {
    try {
      const origAccountId = impersonation.originalAccountId;
      const origRole = impersonation.originalAccountRole || "owner";
      const origContext =
        impersonation.originalContext ||
        (resellerImpersonation.isImpersonating ? "reseller" : isMegaAdmin ? "platform" : "reseller");

      if (origAccountId) {
        const res = await fetch("/api/account/impersonate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "exit",
            originalAccountId: origAccountId,
            originalAccountRole: origRole,
          }),
        });
        if (!res.ok) {
          const data = await res.json();
          console.warn("[AuthProvider] exitTenant API warning:", data.error);
        }
      }

      const emptyImpState: ImpersonationState = {
        isImpersonating: false,
        originalAccountId: null,
        originalAccountRole: null,
        originalContext: "platform",
        targetAccountId: null,
        targetAccountName: null,
      };

      setImpersonation(emptyImpState);
      const returnRoute = origContext === "platform" ? "/platform/tenants" : "/reseller";
      if (typeof window !== "undefined") {
        try {
          localStorage.removeItem("woodesk_impersonation");
          localStorage.setItem("woodesk_active_context", origContext);
        } catch { }
        window.location.assign(returnRoute);
        return;
      }
      setActiveContextState(origContext);

      if (user) {
        lastFetchedUserIdRef.current = null;
        await fetchProfile(user.id);
      }

      router.push(returnRoute);
    } catch (err) {
      console.error("[AuthProvider] exitTenant error:", err);
      throw err;
    }
  }, [impersonation, resellerImpersonation.isImpersonating, isMegaAdmin, user, fetchProfile, router]);

  const enterReseller = useCallback(
    async (targetResellerId: string, targetResellerName: string) => {
      try {
        const res = await fetch("/api/account/impersonate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "enter_reseller", targetResellerId }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || "Não foi possível acessar o portal da revenda.");
        }

        const nextState: ResellerImpersonationState = {
          isImpersonating: true,
          targetResellerId,
          targetResellerName: data.targetReseller?.name || targetResellerName,
        };

        setResellerImpersonation(nextState);
        if (typeof window !== "undefined") {
          try {
            localStorage.setItem("woodesk_reseller_impersonation", JSON.stringify(nextState));
            localStorage.setItem("woodesk_active_context", "reseller");
          } catch { }
          window.location.assign("/reseller");
          return;
        }
        setActiveContextState("reseller");
        router.push("/reseller");
      } catch (err) {
        console.error("[AuthProvider] enterReseller error:", err);
        throw err;
      }
    },
    [router]
  );

  const exitReseller = useCallback(async () => {
    try {
      const res = await fetch("/api/account/impersonate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "exit_reseller" }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        console.warn("[AuthProvider] exitReseller API warning:", data.error);
      }

      setResellerImpersonation({
        isImpersonating: false,
        targetResellerId: null,
        targetResellerName: null,
      });

      if (typeof window !== "undefined") {
        try {
          localStorage.removeItem("woodesk_reseller_impersonation");
          localStorage.setItem("woodesk_active_context", "platform");
        } catch { }
        window.location.assign("/platform/resellers");
        return;
      }
      setActiveContextState("platform");
      router.push("/platform/resellers");
    } catch (err) {
      console.error("[AuthProvider] exitReseller error:", err);
      throw err;
    }
  }, [router]);

  // Signed out is not a broken account — the shell redirects to /login
  // before anything reads this.
  const accountStatus: AccountStatus = !user
    ? "loading"
    : profileLoading
      ? "loading"
      : !profile
        ? "error"
        : derived.accountId && derived.accountRole
          ? "ready"
          : "unlinked";

  const needsNicheOnboarding = useMemo(() => {
    if (profileLoading || modulesLoading) return false;
    if (isMegaAdmin || isSuperAdmin) return false;
    if (impersonation.isImpersonating || resellerImpersonation.isImpersonating) return false;
    if (!derived.canEditSettings || !account) return false;
    if (apiOnboardingCompleted !== null) return !apiOnboardingCompleted;
    return account.onboarding_completed_at === null;
  }, [
    profileLoading,
    modulesLoading,
    isMegaAdmin,
    isSuperAdmin,
    impersonation.isImpersonating,
    resellerImpersonation.isImpersonating,
    derived.canEditSettings,
    account,
    apiOnboardingCompleted,
  ]);

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        loading,
        profileLoading,
        signOut,
        refreshProfile,
        account,
        accountSegment,
        needsNicheOnboarding,
        accountModules,
        modulesLoading,
        hasActiveModule,
        getModuleState,
        refreshModules,
        defaultCurrency: account?.default_currency ?? DEFAULT_CURRENCY,
        accountStatus,
        accountStatusDetail: statusDetail,
        isMegaAdmin,
        isSuperAdmin,
        reseller,
        activeContext,
        switchContext,
        userLevel,
        landingRoute,
        impersonation,
        resellerImpersonation,
        enterTenant,
        exitTenant,
        enterReseller,
        exitReseller,
        ...derived,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

/**
 * useAuth — read the shared auth state from context.
 * Must be used inside an <AuthProvider>.
 */
export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    // Fallback for components rendered outside the provider (shouldn't
    // happen in normal flow, but don't crash the page). Account state
    // collapses to least-privileged null — every `canX` boolean is
    // false so UI gates fail closed.
    return {
      user: null,
      profile: null,
      loading: false,
      profileLoading: false,
      signOut: async () => {
        window.location.href = "/login";
      },
      refreshProfile: async () => { },
      account: null,
      accountSegment: "generico",
      needsNicheOnboarding: false,
      accountModules: [],
      modulesLoading: false,
      hasActiveModule: () => true,
      getModuleState: () => null,
      refreshModules: async () => { },
      defaultCurrency: DEFAULT_CURRENCY,
      // Outside the provider there is nothing to resolve yet — 'loading'
      // keeps the access alert from firing on, say, the login page.
      accountStatus: "loading",
      accountStatusDetail: null,
      accountId: null,
      accountRole: null,
      isOwner: false,
      isAdmin: false,
      isAgent: false,
      isViewer: false,
      canManageMembers: false,
      canEditSettings: false,
      canSendMessages: false,
      isMegaAdmin: false,
      isSuperAdmin: false,
      reseller: null,
      activeContext: "company",
      switchContext: () => { },
      userLevel: "operator",
      landingRoute: "/inbox",
      impersonation: {
        isImpersonating: false,
        originalAccountId: null,
        originalAccountRole: null,
        originalContext: "platform",
        targetAccountId: null,
        targetAccountName: null,
      },
      resellerImpersonation: {
        isImpersonating: false,
        targetResellerId: null,
        targetResellerName: null,
      },
      enterTenant: async () => { },
      exitTenant: async () => { },
      enterReseller: async () => { },
      exitReseller: async () => { },
    };
  }
  return ctx;
}
