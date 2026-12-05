"use client";

import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { createClient } from "@/lib/supabase/client";
import {
  CONVERSATION_SELECT,
  matchesContactFilters,
  normalizeConversations,
} from "@/lib/inbox/conversations";
import { cn } from "@/lib/utils";
import type { Conversation, ConversationStatus, Tag } from "@/types";
import { Search, ChevronDown, X, Clock, MessageSquare, Users, CheckSquare, Trash2, Loader2, RefreshCw } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { computeSlaStatus } from "@/lib/routing/round-robin";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ScrollArea } from "@/components/ui/scroll-area";

interface ConversationListProps {
  activeConversationId: string | null;
  onSelect: (conversation: Conversation) => void;
  conversations: Conversation[];
  onConversationsLoaded: (conversations: Conversation[]) => void;
  onDeleteConversations?: (ids: string[], deleteAll: boolean) => Promise<void>;
  /**
   * Increment to force the fetch effect below to refire. The parent
   * bumps this on realtime reconnect / tab visibility → visible so the
   * list catches up on any events sent while the WS was disconnected
   * or the tab was throttled. Optional so existing callers keep working.
   */
  resyncToken?: number;
  accountId?: string | null;
  currentUserId?: string | null;
  canViewAllConversations?: boolean;
}

const STATUS_COLORS: Record<ConversationStatus, string> = {
  open: "bg-primary",
  pending: "bg-amber-500",
  closed: "bg-muted-foreground",
};



type InboxFilter = ConversationStatus | "all" | "unread" | "waiting" | "breached";
type ChatTab = "direct" | "groups" | "all";
type InboxChannel = { id: string; name: string; connection_state?: string | null };

export function ConversationList({
  activeConversationId,
  onSelect,
  conversations,
  onConversationsLoaded,
  onDeleteConversations,
  resyncToken = 0,
  accountId,
  currentUserId,
  canViewAllConversations = false,
}: ConversationListProps) {
  const t = useTranslations("Inbox.conversationList");
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const FILTER_OPTIONS: { label: string; value: InboxFilter }[] = useMemo(() => [
    { label: t("filterAll"), value: "all" },
    { label: t("filterUnread"), value: "unread" },
    { label: t("filterWaiting"), value: "waiting" },
    { label: t("filterBreached"), value: "breached" },
    { label: t("filterOpen"), value: "open" },
    { label: t("filterPending"), value: "pending" },
    { label: t("filterClosed"), value: "closed" },
  ], [t]);

  // Group conversations must remain visible. Starting on "direct" made
  // a connected instance appear to receive nothing when the latest inbound
  // messages came from groups; users had to discover and switch the tab
  // manually. Keep both conversation types visible by default and let the
  // tabs narrow the list when needed.
  const [chatTab, setChatTab] = useState<ChatTab>("all");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<InboxFilter>("all");
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [channels, setChannels] = useState<InboxChannel[]>([]);
  const [selectedChannelId, setSelectedChannelId] = useState<string>("all");

  const visibleConversations = useMemo(
    () => canViewAllConversations
      ? conversations
      : conversations.filter((conversation) => conversation.assigned_agent_id === currentUserId),
    [canViewAllConversations, conversations, currentUserId],
  );

  // Contact-based filters (issue #272). Tags use OR logic (a conversation
  // matches if its contact carries any selected tag), consistent with
  // Broadcast audience filtering. Company is an exact match on the field.
  const [tags, setTags] = useState<Tag[]>([]);
  const [selectedTagIds, setSelectedTagIds] = useState<string[]>([]);
  const [selectedCompany, setSelectedCompany] = useState<string | null>(null);

  // Keep the latest callback in a ref so the fetch effect below can
  // have a stable, empty-dep identity. Previously the fetch useCallback
  // depended on `onConversationsLoaded`, which depends on the parent's
  // `deepLinkConvId` — so every URL change (including one the parent
  // triggered via router.replace after a click) caused a fresh
  // conversations fetch. That extra refetch was the trigger for the
  // deep-link auto-select running a second time and wiping the active
  // thread's messages.
  // Mutation lives in an effect (not render) per React 19's refs rule;
  // the fetch runs once on mount so it's fine to read the slightly
  // older value — the very next render updates the ref for any
  // subsequent async completion.
  const onConversationsLoadedRef = useRef(onConversationsLoaded);
  useEffect(() => {
    onConversationsLoadedRef.current = onConversationsLoaded;
  });

  useEffect(() => {
    const supabase = createClient();
    let cancelled = false;

    (async () => {
      let query = supabase
        .from("conversations")
        .select(CONVERSATION_SELECT);

      if (accountId) {
        query = query.eq("account_id", accountId);
      }

      const { data, error } = await query.order("last_message_at", { ascending: false });

      if (cancelled) return;

      if (error) {
        // Supabase errors have non-enumerable properties — log fields explicitly
        console.error("Failed to fetch conversations:", {
          message: error.message,
          details: error.details,
          hint: error.hint,
          code: error.code,
        });
        setFetchError(error.message || "Erro ao carregar conversas");
        setLoading(false);
        return;
      }

      setFetchError(null);
      onConversationsLoadedRef.current(normalizeConversations(data ?? []));
      setLoading(false);
    })();

    return () => {
      cancelled = true;
    };
    // `resyncToken` is included so the parent can force a refetch when
    // the realtime channel reconnects or the tab regains focus — catches
    // up on any events sent while the WS was disconnected or throttled.
  }, [resyncToken, accountId]);

  // Tag definitions for the filter picker — loaded once so labels/colours
  // stay stable regardless of which conversations happen to be loaded.
  useEffect(() => {
    const supabase = createClient();
    let cancelled = false;
    (async () => {
      let query = supabase.from("tags").select("*");
      if (accountId) {
        query = query.eq("account_id", accountId);
      }
      const { data } = await query.order("name");
      if (!cancelled && data) setTags(data as Tag[]);
    })();
    return () => {
      cancelled = true;
    };
  }, [accountId]);

  // Load the account's WhatsApp instances once so the operator can scope the
  // inbox to one number instead of mixing conversations from every instance.
  useEffect(() => {
    if (!canViewAllConversations) {
      setChannels([]);
      setSelectedChannelId("all");
      return;
    }
    const supabase = createClient();
    let cancelled = false;

    (async () => {
      let query = supabase
        .from("whatsapp_channels")
        .select("id, name, connection_state")
        .order("name");
      if (accountId) query = query.eq("account_id", accountId);

      const { data } = await query;
      if (!cancelled && data) setChannels(data as InboxChannel[]);
    })();

    return () => {
      cancelled = true;
    };
  }, [accountId, canViewAllConversations]);

  // Company options are derived from the loaded conversations — there's no
  // separate companies table, and only companies with a live conversation
  // are worth offering as an inbox filter.
  const companies = useMemo(() => {
    const set = new Set<string>();
    for (const c of visibleConversations) {
      const co = c.contact?.company?.trim();
      if (co) set.add(co);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [visibleConversations]);

  const tagsById = useMemo(() => {
    const m = new Map<string, Tag>();
    for (const t of tags) m.set(t.id, t);
    return m;
  }, [tags]);

  const filtered = useMemo(() => {
    let result = visibleConversations;

    if (chatTab === "direct") {
      result = result.filter((c) => !c.contact?.phone?.includes("@g.us"));
    } else if (chatTab === "groups") {
      result = result.filter((c) => Boolean(c.contact?.phone?.includes("@g.us")));
    }

    if (selectedChannelId !== "all") {
      result = result.filter((c) => c.channel?.id === selectedChannelId);
    }

    if (filter === "unread") {
      result = result.filter((c) => c.unread_count > 0);
    } else if (filter === "waiting") {
      result = result.filter((c) => Boolean(c.waiting_since));
    } else if (filter === "breached") {
      result = result.filter((c) => {
        if (!c.waiting_since) return false;
        return computeSlaStatus(c.waiting_since).status === "breached";
      });
    } else if (filter !== "all") {
      result = result.filter((c) => c.status === filter);
    }

    // Contact-based filters (tags via OR logic, exact company match).
    if (selectedTagIds.length > 0 || selectedCompany !== null) {
      result = result.filter((c) =>
        matchesContactFilters(c, {
          tagIds: selectedTagIds,
          company: selectedCompany,
        })
      );
    }

    if (search.trim()) {
      const q = search.toLowerCase();
      result = result.filter((c) => {
        const name = c.contact?.name?.toLowerCase() ?? "";
        const phone = c.contact?.phone?.toLowerCase() ?? "";
        const lastMsg = c.last_message_text?.toLowerCase() ?? "";
        return name.includes(q) || phone.includes(q) || lastMsg.includes(q);
      });
    }

    return result.slice().sort((a, b) => {
      const aTime = a.last_message_at ? new Date(a.last_message_at).getTime() : 0;
      const bTime = b.last_message_at ? new Date(b.last_message_at).getTime() : 0;
      return bTime - aTime;
    });
  }, [visibleConversations, chatTab, filter, search, selectedTagIds, selectedCompany, selectedChannelId]);

  const toggleTag = useCallback((id: string) => {
    setSelectedTagIds((prev) =>
      prev.includes(id) ? prev.filter((t) => t !== id) : [...prev, id]
    );
  }, []);

  const clearContactFilters = useCallback(() => {
    setSelectedTagIds([]);
    setSelectedCompany(null);
  }, []);

  const hasContactFilters = selectedTagIds.length > 0 || selectedCompany !== null;

  const handleSearchChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      setSearch(e.target.value);
    },
    []
  );

  const handleSelect = useCallback(
    (conv: Conversation) => {
      onSelect(conv);
    },
    [onSelect]
  );

  const handleSyncWhatsApp = useCallback(async () => {
    try {
      setSyncing(true);
      const res = await fetch("/api/whatsapp/sync", { method: "POST" });
      const json = await res.json();
      if (!res.ok) {
        const detail = Array.isArray(json.details) && json.details.length > 0
          ? ` (${json.details[0]})`
          : "";
        throw new Error((json.error || "Erro ao sincronizar conversas") + detail);
      }
      toast.success(
        json.synced
          ? `${json.synced} conversas e grupos sincronizados!`
          : "Conversas e grupos já estão em dia!"
      );
      const supabase = createClient();
      let query = supabase.from("conversations").select(CONVERSATION_SELECT);
      if (accountId) query = query.eq("account_id", accountId);
      const { data } = await query.order("last_message_at", { ascending: false });
      if (data) {
        onConversationsLoadedRef.current(normalizeConversations(data));
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao sincronizar");
    } finally {
      setSyncing(false);
    }
  }, [accountId]);

  const activeFilter = FILTER_OPTIONS.find((o) => o.value === filter);
  const activeChannel = channels.find((channel) => channel.id === selectedChannelId);

  return (
    // Compact operator layout: reserve more space for the active conversation.
    <div className="flex h-full w-full flex-col bg-card shrink-0">
      {/* Search + Filter */}
      <div className="space-y-2 border-b border-border p-3">
        {/* Segmented Chat Type Switcher */}
        <div className="grid grid-cols-3 gap-1 rounded-lg bg-muted p-1">
          <button
            type="button"
            onClick={() => setChatTab("direct")}
            title={t("tabDirect")}
            className={cn(
              "flex min-w-0 items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium transition-all",
              chatTab === "direct"
                ? "bg-card text-foreground shadow-sm font-semibold"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            <MessageSquare className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{t("tabDirect")}</span>
          </button>
          <button
            type="button"
            onClick={() => setChatTab("groups")}
            title={t("tabGroups")}
            className={cn(
              "flex min-w-0 items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium transition-all",
              chatTab === "groups"
                ? "bg-card text-emerald-600 dark:text-emerald-400 shadow-sm font-semibold"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            <Users className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{t("tabGroups")}</span>
          </button>
          <button
            type="button"
            onClick={() => setChatTab("all")}
            title={t("tabAll")}
            className={cn(
              "flex min-w-0 items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium transition-all",
              chatTab === "all"
                ? "bg-card text-foreground shadow-sm font-semibold"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            <span className="truncate">{t("tabAll")}</span>
          </button>
        </div>

        <div className="relative">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={handleSearchChange}
            placeholder={t("searchPlaceholder")}
            className="border-border bg-muted pl-9 text-sm text-foreground placeholder-muted-foreground focus:border-primary/50"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1">
          {canViewAllConversations && <DropdownMenu>
            <DropdownMenuTrigger
              className={cn(
                "inline-flex max-w-44 items-center justify-center gap-1 rounded-md px-2 h-7 text-xs hover:bg-muted",
                selectedChannelId !== "all"
                  ? "text-primary"
                  : "text-muted-foreground hover:text-foreground",
              )}
              aria-label="Filtrar por instância do WhatsApp"
            >
              <span className="truncate">
                {activeChannel?.name ?? "Todas as instâncias"}
              </span>
              <ChevronDown className="h-3 w-3 shrink-0" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-56 border-border bg-popover">
              <DropdownMenuItem
                onClick={() => setSelectedChannelId("all")}
                className={cn(
                  "text-sm",
                  selectedChannelId === "all"
                    ? "text-primary"
                    : "text-popover-foreground",
                )}
              >
                Todas as instâncias
              </DropdownMenuItem>
              {channels.map((channel) => (
                <DropdownMenuItem
                  key={channel.id}
                  onClick={() => setSelectedChannelId(channel.id)}
                  className={cn(
                    "text-sm",
                    selectedChannelId === channel.id
                      ? "text-primary"
                      : "text-popover-foreground",
                  )}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <span
                      className={cn(
                        "h-2 w-2 shrink-0 rounded-full",
                        channel.connection_state === "connected"
                          ? "bg-emerald-500"
                          : "bg-muted-foreground/40",
                      )}
                    />
                    <span className="truncate">{channel.name}</span>
                  </span>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>}

          <DropdownMenu>
            <DropdownMenuTrigger className="inline-flex items-center justify-center h-7 gap-1 px-2 text-xs text-muted-foreground hover:text-foreground rounded-md hover:bg-muted">
              {activeFilter?.label ?? t("filterAll")}
              <ChevronDown className="h-3 w-3" />
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="start"
              className="border-border bg-popover"
            >
              {FILTER_OPTIONS.map((opt) => (
                <DropdownMenuItem
                  key={opt.value}
                  onClick={() => setFilter(opt.value)}
                  className={cn(
                    "text-sm",
                    filter === opt.value
                      ? "text-primary"
                      : "text-popover-foreground"
                  )}
                >
                  {opt.label}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>

          {tags.length > 0 && (
            <DropdownMenu>
              <DropdownMenuTrigger
                className={cn(
                  "inline-flex items-center justify-center h-7 gap-1 px-2 text-xs rounded-md hover:bg-muted",
                  selectedTagIds.length > 0
                    ? "text-primary"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                {t("tags")}
                {selectedTagIds.length > 0 && (
                  <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold text-primary-foreground">
                    {selectedTagIds.length}
                  </span>
                )}
                <ChevronDown className="h-3 w-3" />
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="start"
                className="max-h-64 w-56 border-border bg-popover"
              >
                {tags.map((t) => (
                  <DropdownMenuCheckboxItem
                    key={t.id}
                    checked={selectedTagIds.includes(t.id)}
                    onCheckedChange={() => toggleTag(t.id)}
                    className="text-sm text-popover-foreground"
                  >
                    <span className="flex items-center gap-2">
                      <span
                        className="h-2 w-2 shrink-0 rounded-full"
                        style={{ backgroundColor: t.color }}
                      />
                      <span className="truncate">{t.name}</span>
                    </span>
                  </DropdownMenuCheckboxItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          )}

          {companies.length > 0 && (
            <DropdownMenu>
              <DropdownMenuTrigger
                className={cn(
                  "inline-flex max-w-40 items-center justify-center h-7 gap-1 px-2 text-xs rounded-md hover:bg-muted",
                  selectedCompany
                    ? "text-primary"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                <span className="truncate">{selectedCompany ?? t("company")}</span>
                <ChevronDown className="h-3 w-3 shrink-0" />
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="start"
                className="max-h-64 w-56 border-border bg-popover"
              >
                <DropdownMenuItem
                  onClick={() => setSelectedCompany(null)}
                  className={cn(
                    "text-sm",
                    selectedCompany === null
                      ? "text-primary"
                      : "text-popover-foreground"
                  )}
                >
                  {t("allCompanies")}
                </DropdownMenuItem>
                {companies.map((co) => (
                  <DropdownMenuItem
                    key={co}
                    onClick={() => setSelectedCompany(co)}
                    className={cn(
                      "text-sm",
                      selectedCompany === co
                        ? "text-primary"
                        : "text-popover-foreground"
                    )}
                  >
                    <span className="truncate">{co}</span>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          )}

          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={handleSyncWhatsApp}
            disabled={syncing}
            className="ml-auto inline-flex h-7 items-center gap-1 rounded-md px-2 text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
            title="Sincronizar grupos e conversas do WhatsApp"
          >
            <RefreshCw className={cn("h-3.5 w-3.5", syncing && "animate-spin text-primary")} />
            <span>{syncing ? "Sincronizando..." : "Sincronizar"}</span>
          </Button>

          {onDeleteConversations && filtered.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setSelectionMode((prev) => {
                  if (prev) setSelectedIds(new Set());
                  return !prev;
                });
              }}
              className={cn(
                "inline-flex h-7 items-center gap-1 rounded-md border px-2 text-xs transition-colors",
                selectionMode
                  ? "border-primary/40 bg-primary/15 text-primary font-medium"
                  : "border-border/60 text-muted-foreground hover:bg-muted hover:text-foreground"
              )}
              title="Selecionar conversas para exclusão em massa"
            >
              <CheckSquare className="h-3.5 w-3.5" />
              <span>{selectionMode ? "Cancelar" : "Selecionar"}</span>
            </button>
          )}
        </div>

        {selectionMode && onDeleteConversations && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-2.5 py-2 text-xs">
            <div className="flex items-center gap-2">
              <Checkbox
                checked={
                  filtered.length > 0 && filtered.every((c) => selectedIds.has(c.id))
                }
                indeterminate={
                  filtered.some((c) => selectedIds.has(c.id)) &&
                  !filtered.every((c) => selectedIds.has(c.id))
                }
                onCheckedChange={(checked) => {
                  if (checked) {
                    setSelectedIds(new Set(filtered.map((c) => c.id)));
                  } else {
                    setSelectedIds(new Set());
                  }
                }}
                aria-label="Selecionar todas as conversas filtradas"
              />
              <button
                type="button"
                onClick={() => {
                  const allFilteredSelected =
                    filtered.length > 0 && filtered.every((c) => selectedIds.has(c.id));
                  if (allFilteredSelected) {
                    setSelectedIds(new Set());
                  } else {
                    setSelectedIds(new Set(filtered.map((c) => c.id)));
                  }
                }}
                className="font-medium text-primary hover:underline"
              >
                {filtered.length > 0 && filtered.every((c) => selectedIds.has(c.id))
                  ? "Desmarcar todas"
                  : `Selecionar todas (${filtered.length})`}
              </button>
              <span className="text-muted-foreground">
                • {selectedIds.size} selecionada(s)
              </span>
            </div>

            <Button
              type="button"
              size="sm"
              variant="destructive"
              disabled={selectedIds.size === 0 || deleting}
              onClick={() => setConfirmDeleteOpen(true)}
              className="h-7 px-2.5 text-xs"
            >
              <Trash2 className="mr-1 h-3.5 w-3.5" />
              Excluir ({selectedIds.size})
            </Button>
          </div>
        )}

        {hasContactFilters && (
          <div className="flex flex-wrap items-center gap-1">
            {selectedTagIds.map((id) => {
              const tag = tagsById.get(id);
              return (
                <button
                  key={id}
                  onClick={() => toggleTag(id)}
                  className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[11px] text-foreground hover:bg-muted/70"
                >
                  <span
                    className="h-1.5 w-1.5 shrink-0 rounded-full"
                    style={{ backgroundColor: tag?.color ?? "var(--muted-foreground)" }}
                  />
                  <span className="max-w-24 truncate">{tag?.name ?? t("tags")}</span>
                  <X className="h-3 w-3" />
                </button>
              );
            })}
            {selectedCompany && (
              <button
                onClick={() => setSelectedCompany(null)}
                className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[11px] text-foreground hover:bg-muted/70"
              >
                <span className="max-w-24 truncate">{selectedCompany}</span>
                <X className="h-3 w-3" />
              </button>
            )}
            <button
              onClick={clearContactFilters}
              className="px-1 text-[11px] text-muted-foreground hover:text-foreground"
            >
              {t("clearAll")}
            </button>
          </div>
        )}
      </div>

      {/* Conversation Items.
          `min-h-0` is load-bearing: a flex child defaults to
          min-height:auto, so without it this ScrollArea grows to fit
          every conversation instead of shrinking to the remaining
          space — the list then overflows and gets clipped by the
          parent's overflow-hidden with no scrollbar (issue #229). */}
      <ScrollArea className="min-h-0 flex-1">
        {loading ? (
          <div className="flex items-center justify-center py-12">
            <div className="h-5 w-5 animate-spin rounded-full border-2 border-primary border-t-transparent" />
          </div>
        ) : fetchError ? (
          <div className="px-4 py-12 text-center space-y-2">
            <p className="text-sm text-destructive">Erro ao carregar conversas</p>
            <p className="text-xs text-muted-foreground">{fetchError}</p>
          </div>
        ) : filtered.length === 0 ? (
          <div className="px-4 py-12 text-center space-y-3">
            <p className="text-sm text-muted-foreground">{t("noConversations")}</p>
            {!search.trim() && filter === "all" && selectedChannelId === "all" && !hasContactFilters && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleSyncWhatsApp}
                disabled={syncing}
                className="gap-1.5 text-xs"
              >
                <RefreshCw className={cn("h-3.5 w-3.5", syncing && "animate-spin")} />
                {syncing ? "Sincronizando..." : "Sincronizar conversas e grupos"}
              </Button>
            )}
          </div>
        ) : (
          <div className="flex flex-col">
            {filtered.map((conv) => (
              <ConversationItem
                key={conv.id}
                conversation={conv}
                isActive={conv.id === activeConversationId}
                selectionMode={selectionMode}
                selected={selectedIds.has(conv.id)}
                onToggleSelect={(id) => {
                  setSelectedIds((prev) => {
                    const next = new Set(prev);
                    if (next.has(id)) next.delete(id);
                    else next.add(id);
                    return next;
                  });
                }}
                onSelect={handleSelect}
                t={t}
              />
            ))}
          </div>
        )}
      </ScrollArea>

      <Dialog open={confirmDeleteOpen} onOpenChange={setConfirmDeleteOpen}>
        <DialogContent className="sm:max-w-md p-6">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-destructive">
              <Trash2 className="h-5 w-5" />
              Excluir conversas selecionadas?
            </DialogTitle>
            <DialogDescription>
              Você está prestes a excluir <strong>{selectedIds.size}</strong> conversa(s) e todas as suas mensagens do sistema e do banco de dados. Esta ação não pode ser desfeita.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={deleting}
              onClick={() => setConfirmDeleteOpen(false)}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={deleting}
              onClick={async () => {
                if (!onDeleteConversations || selectedIds.size === 0) return;
                setDeleting(true);
                try {
                  const ids = Array.from(selectedIds);
                  const isAllAccount =
                    chatTab === "all" &&
                    filter === "all" &&
                    selectedChannelId === "all" &&
                    !search.trim() &&
                    selectedTagIds.length === 0 &&
                    selectedCompany === null &&
                    ids.length === conversations.length;
                  await onDeleteConversations(
                    isAllAccount && canViewAllConversations && conversations.length >= 1000
                      ? []
                      : ids,
                    isAllAccount
                  );
                  setSelectedIds(new Set());
                  setSelectionMode(false);
                  setConfirmDeleteOpen(false);
                } finally {
                  setDeleting(false);
                }
              }}
            >
              {deleting && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
              Excluir permanentemente
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

interface ConversationItemProps {
  conversation: Conversation;
  isActive: boolean;
  selectionMode?: boolean;
  selected?: boolean;
  onToggleSelect?: (id: string) => void;
  onSelect: (conversation: Conversation) => void;
  t: ReturnType<typeof useTranslations>;
}

function ConversationItem({
  conversation,
  isActive,
  selectionMode = false,
  selected = false,
  onToggleSelect,
  onSelect,
  t,
}: ConversationItemProps) {
  const contact = conversation.contact;
  const isGroup = Boolean(
    contact?.phone?.includes("@g.us") || contact?.company === "Grupo WhatsApp"
  );
  const leadName = contact?.name || (isGroup ? (t("whatsappGroup") || "Grupo WhatsApp") : contact?.phone) || t("unknown");
  const displayName = leadName;
  const initials = leadName.charAt(0).toUpperCase();

  const handleClick = useCallback(() => {
    if (selectionMode && onToggleSelect) {
      onToggleSelect(conversation.id);
      return;
    }
    onSelect(conversation);
  }, [selectionMode, onToggleSelect, onSelect, conversation]);

  const timeAgo = conversation.last_message_at
    ? formatDistanceToNow(new Date(conversation.last_message_at), {
      addSuffix: false,
    })
    : "";

  const sla = conversation.waiting_since
    ? computeSlaStatus(conversation.waiting_since)
    : null;

  return (
    <button
      onClick={handleClick}
      className={cn(
        "flex w-full items-start gap-3 px-3 py-3 text-left transition-colors hover:bg-muted/50",
        isActive && !selectionMode && "border-l-2 border-primary bg-muted/70",
        selectionMode && selected && "bg-primary/5"
      )}
    >
      {selectionMode && (
        <div className="pt-2.5 shrink-0" onClick={(e) => e.stopPropagation()}>
          <Checkbox
            checked={selected}
            onCheckedChange={() => onToggleSelect?.(conversation.id)}
            aria-label={`Selecionar ${displayName}`}
          />
        </div>
      )}
      {/* Avatar */}
      <div
        className={cn(
          "flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-medium",
          isGroup
            ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20"
            : "bg-muted text-foreground"
        )}
      >
        {contact?.avatar_url ? (
          <img
            src={contact.avatar_url}
            alt={leadName}
            className="h-10 w-10 rounded-full object-cover"
          />
        ) : isGroup ? (
          <Users className="h-5 w-5" />
        ) : (
          initials
        )}
      </div>

      {/* Content */}
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="truncate text-sm font-medium text-foreground">
              {displayName}
            </span>
            {isGroup && (
              <span className="shrink-0 rounded bg-emerald-500/10 px-1.5 py-0.2 text-[9px] font-semibold text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                {t("groupBadge") || "Grupo"}
              </span>
            )}
          </div>
          <span className="shrink-0 text-[10px] text-muted-foreground">{timeAgo}</span>
        </div>
        {sla && (
          <div className="mt-1">
            <span
              className={cn(
                "inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium border transition-colors",
                sla.status === "breached" &&
                "bg-destructive/15 text-destructive border-destructive/30 font-bold animate-pulse",
                sla.status === "warning" &&
                "bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30 font-semibold",
                sla.status === "ok" &&
                "bg-muted text-muted-foreground border-border"
              )}
              title={`Aguardando resposta há ${sla.formattedElapsed}`}
            >
              <Clock className="h-2.5 w-2.5 shrink-0" />
              {sla.status === "breached" ? `${sla.formattedElapsed} SLA` : sla.formattedElapsed}
            </span>
          </div>
        )}
        <div className="mt-0.5 flex items-center justify-between gap-2">
          <p className="truncate text-xs text-muted-foreground">
            {conversation.last_message_text || t("noMessagesYet")}
          </p>
          <div className="flex shrink-0 items-center gap-1.5">
            {conversation.unread_count > 0 && (
              <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold text-primary-foreground">
                {conversation.unread_count}
              </span>
            )}
            <span
              className={cn(
                "h-2 w-2 rounded-full",
                STATUS_COLORS[conversation.status]
              )}
              title={conversation.status}
            />
          </div>
        </div>
      </div>
    </button>
  );
}
