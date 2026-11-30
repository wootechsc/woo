"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { fetchAccountMembers } from "@/lib/account/members";
import { CURRENCIES } from "@/lib/currency";
import type {
  Contact,
  Conversation,
  Deal,
  DealStatus,
  PipelineStage,
  Profile,
} from "@/types";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Check,
  X,
  Trash2,
  MessageSquare,
  DollarSign,
  Loader2,
  Briefcase,
  Building2,
  Phone,
  Mail,
} from "lucide-react";
import { toast } from "sonner";
import { useTranslations } from "next-intl";

interface DealFormProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  deal?: Deal | null;
  pipelineId: string;
  stages: PipelineStage[];
  defaultStageId?: string;
  /**
   * Segment lead sources / loss reasons. Present only once migration
   * 047 is applied (the pipelines page resolves the account segment);
   * undefined keeps the legacy form with no origin/loss fields.
   */
  origins?: string[];
  lossReasons?: string[];
  onSaved: () => void;
}

export function DealForm({
  open,
  onOpenChange,
  deal,
  pipelineId,
  stages,
  defaultStageId,
  origins,
  lossReasons,
  onSaved,
}: DealFormProps) {
  const t = useTranslations("Pipelines.form");
  const supabase = createClient();
  const { accountId, defaultCurrency } = useAuth();

  const hasOrigins = !!origins && origins.length > 0;
  const hasLossReasons = !!lossReasons && lossReasons.length > 0;

  const [title, setTitle] = useState("");
  const [value, setValue] = useState("");
  const [currency, setCurrency] = useState(defaultCurrency);
  const [contactId, setContactId] = useState("");
  const [stageId, setStageId] = useState("");
  const [assignedTo, setAssignedTo] = useState("");
  const [expectedCloseDate, setExpectedCloseDate] = useState("");
  const [nextActionAt, setNextActionAt] = useState("");
  const [notes, setNotes] = useState("");
  const [origin, setOrigin] = useState("");

  const [contacts, setContacts] = useState<Contact[]>([]);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [linkedConversation, setLinkedConversation] =
    useState<Conversation | null>(null);

  const [saving, setSaving] = useState(false);
  const [statusAction, setStatusAction] = useState<DealStatus | null>(null);
  const [confirmLoss, setConfirmLoss] = useState(false);
  const [lossReason, setLossReason] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  // Reset the form fields every time the sheet opens or its input
  // props change. This is a legitimate prop-driven sync; the rule is
  // over-cautious here, hence the block-level disable.
  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    if (!open) return;
    setConfirmDelete(false);
    setConfirmLoss(false);
    setLossReason("");
    if (deal) {
      setTitle(deal.title);
      setValue(String(deal.value ?? ""));
      setCurrency(deal.currency || defaultCurrency);
      // contact_id is nullable when the contact has been deleted
      // (migration 004: ON DELETE SET NULL). "" means "no selection".
      setContactId(deal.contact_id ?? "");
      setStageId(deal.stage_id);
      setAssignedTo(deal.assigned_to ?? "");
      setExpectedCloseDate(deal.expected_close_date ?? "");
      setNextActionAt(
        (deal as Deal & { next_action_at?: string | null }).next_action_at
          ? String((deal as Deal & { next_action_at?: string | null }).next_action_at).slice(0, 16)
          : "",
      );
      setNotes(deal.notes ?? "");
      setOrigin(deal.origin ?? "");
    } else {
      setTitle("");
      setValue("");
      setCurrency(defaultCurrency);
      setContactId("");
      setStageId(defaultStageId || stages[0]?.id || "");
      setAssignedTo("");
      setExpectedCloseDate("");
      setNextActionAt("");
      setNotes("");
      setOrigin("");
    }
  }, [open, deal, defaultStageId, stages, defaultCurrency]);
  /* eslint-enable react-hooks/set-state-in-effect */

  // Load supporting data once the sheet is open
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    (async () => {
      const [c, p, visibleMembers] = await Promise.all([
        supabase.from("contacts").select("*").order("name"),
        supabase.from("profiles").select("*").order("full_name"),
        fetchAccountMembers(),
      ]);
      if (cancelled) return;
      setContacts((c.data ?? []) as Contact[]);
      const rawProfiles = (p.data ?? []) as Profile[];
      if (visibleMembers.length > 0) {
        const allowedIds = new Set(visibleMembers.map((m) => m.user_id));
        setProfiles(rawProfiles.filter((prof) => allowedIds.has(prof.user_id)));
      } else {
        setProfiles(rawProfiles);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, supabase]);

  // Fetch linked conversation for the selected contact (newest open one).
  // Clearing on no-selection is sync with prop state; the populated
  // case runs setLinkedConversation inside the async fetch callback.
  useEffect(() => {
    if (!open || !contactId) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setLinkedConversation(null);
      return;
    }
    let cancelled = false;
    (async () => {
      const { data } = await supabase
        .from("conversations")
        .select("*")
        .eq("contact_id", contactId)
        .order("last_message_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (cancelled) return;
      setLinkedConversation((data as Conversation | null) ?? null);
    })();
    return () => {
      cancelled = true;
    };
  }, [open, contactId, supabase]);

  async function handleSave() {
    if (!title.trim() || !contactId || !stageId) {
      toast.error(t("toastRequired"));
      return;
    }
    setSaving(true);

    const payload: Record<string, unknown> = {
      title: title.trim(),
      value: parseFloat(value) || 0,
      currency,
      contact_id: contactId,
      pipeline_id: pipelineId,
      stage_id: stageId,
      assigned_to: assignedTo || null,
      notes: notes.trim() || null,
      expected_close_date: expectedCloseDate || null,
    };
    // Only send `origin` / `next_action_at` once 047 is applied —
    // sending them pre-047 would fail against missing columns.
    if (hasOrigins) {
      payload.origin = origin || null;
      payload.next_action_at = nextActionAt ? new Date(nextActionAt).toISOString() : null;
    }

    if (deal) {
      const { error } = await supabase
        .from("deals")
        .update(payload)
        .eq("id", deal.id);
      if (error) {
        toast.error(t("toastFailedSave"));
        setSaving(false);
        return;
      }
    } else {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      const user = session?.user;
      if (!user) {
        toast.error(t("toastNotSignedIn"));
        setSaving(false);
        return;
      }
      if (!accountId) {
        toast.error(t("toastNotLinked"));
        setSaving(false);
        return;
      }
      const { error } = await supabase
        .from("deals")
        .insert({ ...payload, user_id: user.id, account_id: accountId, status: "open" });
      if (error) {
        toast.error(t("toastFailedCreate"));
        setSaving(false);
        return;
      }
    }

    setSaving(false);
    toast.success(deal ? t("toastUpdated") : t("toastCreated"));
    onOpenChange(false);
    onSaved();
  }

  async function handleStatusChange(status: DealStatus, reason?: string) {
    if (!deal) return;
    setStatusAction(status);

    const update: Record<string, unknown> = { status };
    // Loss metadata rides only on the segment-aware installs (047);
    // pre-047 the `loss_reason`/`lost_at` columns don't exist yet.
    if (hasLossReasons) {
      if (status === "lost") {
        update.loss_reason = reason?.trim() || null;
        update.lost_at = new Date().toISOString();
      } else {
        // Winning or reopening clears any previous loss metadata.
        update.loss_reason = null;
        update.lost_at = null;
      }
    }

    const { error } = await supabase
      .from("deals")
      .update(update)
      .eq("id", deal.id);
    setStatusAction(null);
    if (error) {
      toast.error(t("toastFailedStatus"));
      return;
    }
    setConfirmLoss(false);
    toast.success(
      status === "won" ? t("toastMarkedWon") : status === "lost" ? t("toastMarkedLost") : t("toastReopened"),
    );
    onOpenChange(false);
    onSaved();
  }

  function requestLost() {
    // Ask for a reason only when the segment actually defines one;
    // otherwise fall back to a one-click loss (legacy behavior).
    if (hasLossReasons) {
      setLossReason("");
      setConfirmLoss(true);
      return;
    }
    void handleStatusChange("lost");
  }

  async function handleDelete() {
    if (!deal) return;
    setDeleting(true);
    const { error } = await supabase.from("deals").delete().eq("id", deal.id);
    setDeleting(false);
    if (error) {
      toast.error(t("toastFailedDelete"));
      return;
    }
    toast.success(t("toastDeleted"));
    setConfirmDelete(false);
    onOpenChange(false);
    onSaved();
  }

  const selectedContact = contacts.find((c) => c.id === contactId) || null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="bg-popover border-border text-popover-foreground sm:max-w-2xl max-h-[90vh] overflow-y-auto p-6">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-lg text-popover-foreground">
            <Briefcase className="h-5 w-5 text-primary" />
            {deal ? t("editDeal") : t("newDeal")}
          </DialogTitle>
          <DialogDescription>
            Preencha os dados da oportunidade comercial, contato vinculado e previsão de fechamento.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2 space-y-1.5">
              <Label className="text-xs text-muted-foreground">{t("title")} *</Label>
              <Input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={t("titlePlaceholder")}
                className="border-border bg-background text-foreground"
              />
            </div>

            <div className="sm:col-span-2 space-y-1.5">
              <Label className="text-xs text-muted-foreground">{t("contact")} *</Label>
              <select
                value={contactId}
                onChange={(e) => setContactId(e.target.value)}
                className="h-9 w-full rounded-lg border border-border bg-background px-2.5 text-sm text-foreground outline-none focus:border-primary focus:ring-1 focus:ring-primary"
              >
                <option value="">{t("selectContact")}</option>
                {contacts.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name || c.phone} {c.company ? `— ${c.company}` : ""}
                  </option>
                ))}
              </select>

              {selectedContact && (
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/70 bg-muted/30 px-3 py-2 text-xs">
                  <div className="flex flex-wrap items-center gap-3 text-muted-foreground">
                    {selectedContact.phone && (
                      <span className="inline-flex items-center gap-1 font-mono text-foreground">
                        <Phone className="h-3 w-3 text-emerald-500" /> {selectedContact.phone}
                      </span>
                    )}
                    {selectedContact.email && (
                      <span className="inline-flex items-center gap-1">
                        <Mail className="h-3 w-3 text-primary" /> {selectedContact.email}
                      </span>
                    )}
                    {selectedContact.company && (
                      <span className="inline-flex items-center gap-1">
                        <Building2 className="h-3 w-3" /> {selectedContact.company}
                      </span>
                    )}
                  </div>
                  {linkedConversation && (
                    <Link
                      href="/inbox"
                      className="inline-flex items-center gap-1.5 rounded-md bg-primary/10 px-2 py-1 text-xs font-medium text-primary hover:bg-primary/20"
                    >
                      <MessageSquare className="h-3 w-3" />
                      {t("linkToConversation")}
                    </Link>
                  )}
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">{t("value")}</Label>
              <div className="relative">
                <DollarSign className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input
                  type="number"
                  value={value}
                  onChange={(e) => setValue(e.target.value)}
                  placeholder="0,00"
                  className="border-border bg-background pl-8 text-foreground"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">{t("currency")}</Label>
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
                className="h-9 w-full rounded-lg border border-border bg-background px-2.5 text-sm text-foreground outline-none focus:border-primary"
              >
                {CURRENCIES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">{t("stage")} *</Label>
              <select
                value={stageId}
                onChange={(e) => setStageId(e.target.value)}
                className="h-9 w-full rounded-lg border border-border bg-background px-2.5 text-sm text-foreground outline-none focus:border-primary"
              >
                {stages.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">{t("assignedTo")}</Label>
              <select
                value={assignedTo}
                onChange={(e) => setAssignedTo(e.target.value)}
                className="h-9 w-full rounded-lg border border-border bg-background px-2.5 text-sm text-foreground outline-none focus:border-primary"
              >
                <option value="">{t("unassigned")}</option>
                {profiles.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.full_name || p.email}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">{t("expectedCloseDate")}</Label>
              <Input
                type="date"
                value={expectedCloseDate}
                onChange={(e) => setExpectedCloseDate(e.target.value)}
                className="border-border bg-background text-foreground"
              />
            </div>

            {hasOrigins && (
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">Próximo Follow-up</Label>
                <Input
                  type="datetime-local"
                  value={nextActionAt}
                  onChange={(e) => setNextActionAt(e.target.value)}
                  className="border-border bg-background text-foreground"
                />
              </div>
            )}

            {hasOrigins && (
              <div className="sm:col-span-2 space-y-1.5">
                <Label className="text-xs text-muted-foreground">{t("origin")}</Label>
                <select
                  value={origin}
                  onChange={(e) => setOrigin(e.target.value)}
                  className="h-9 w-full rounded-lg border border-border bg-background px-2.5 text-sm text-foreground outline-none focus:border-primary focus:ring-1 focus:ring-primary"
                >
                  <option value="">{t("selectOrigin")}</option>
                  {origins?.map((o) => (
                    <option key={o} value={o}>
                      {o}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="sm:col-span-2 space-y-1.5">
              <Label className="text-xs text-muted-foreground">{t("notes")}</Label>
              <Textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder={t("notesPlaceholder")}
                className="min-h-[90px] border-border bg-background text-foreground"
              />
            </div>
          </div>

          {deal && (
            <div className="space-y-2 rounded-lg border border-border bg-muted/50 p-3">
              <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                {t("status")}
              </p>
              <div className="flex gap-2">
                <Button
                  type="button"
                  onClick={() => handleStatusChange("won")}
                  disabled={!!statusAction || deal.status === "won"}
                  className="flex-1 bg-primary text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
                >
                  {statusAction === "won" ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <>
                      <Check className="mr-1 h-4 w-4" />
                      {t("markAsWon")}
                    </>
                  )}
                </Button>
                <Button
                  type="button"
                  onClick={requestLost}
                  disabled={!!statusAction || deal.status === "lost"}
                  className="flex-1 bg-red-600 text-white hover:bg-red-700 disabled:opacity-50"
                >
                  {statusAction === "lost" ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <>
                      <X className="mr-1 h-4 w-4" />
                      {t("markAsLost")}
                    </>
                  )}
                </Button>
              </div>

              {confirmLoss && (
                <div className="space-y-2 rounded-md border border-red-500/30 bg-red-500/10 p-3">
                  <p className="text-xs font-medium text-red-300">{t("lossReasonPrompt")}</p>
                  <select
                    value={lossReason}
                    onChange={(e) => setLossReason(e.target.value)}
                    className="h-9 w-full rounded-lg border border-border bg-muted px-2.5 text-sm text-foreground outline-none focus:border-primary focus:ring-1 focus:ring-primary"
                  >
                    <option value="">{t("selectLossReason")}</option>
                    {lossReasons?.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmLoss(false)}
                      disabled={!!statusAction}
                      className="rounded px-2 py-1 text-xs text-muted-foreground hover:bg-muted"
                    >
                      {t("cancel")}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleStatusChange("lost", lossReason)}
                      disabled={!!statusAction}
                      className="rounded bg-red-600 px-2 py-1 text-xs font-medium text-white hover:bg-red-700 disabled:opacity-50"
                    >
                      {statusAction === "lost" ? t("saving") : t("confirmLoss")}
                    </button>
                  </div>
                </div>
              )}

              {deal.status && deal.status !== "open" && (
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => handleStatusChange("open")}
                  disabled={!!statusAction}
                  className="w-full text-muted-foreground hover:text-foreground"
                >
                  {t("reopenDeal")}
                </Button>
              )}
            </div>
          )}

          {deal &&
            (confirmDelete ? (
              <div className="flex items-center justify-between gap-2 rounded-md border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs">
                <span className="text-red-300">{t("deletePrompt")}</span>
                <div className="flex gap-1">
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    disabled={deleting}
                    className="rounded px-2 py-1 text-muted-foreground hover:bg-muted"
                  >
                    {t("cancel")}
                  </button>
                  <button
                    type="button"
                    onClick={handleDelete}
                    disabled={deleting}
                    className="rounded bg-red-600 px-2 py-1 font-medium text-white hover:bg-red-700 disabled:opacity-50"
                  >
                    {deleting ? t("deleting") : t("confirm")}
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="flex w-full items-center justify-center gap-1 text-xs text-red-400 hover:text-red-300 pt-1"
              >
                <Trash2 className="h-3 w-3" />
                {t("deleteDeal")}
              </button>
            ))}
        </div>

        <DialogFooter className="pt-2">
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            className="border-border text-muted-foreground hover:bg-muted"
          >
            {t("cancel")}
          </Button>
          <Button
            onClick={handleSave}
            disabled={saving || !title.trim() || !contactId || !stageId}
            className="bg-primary text-primary-foreground hover:bg-primary/90"
          >
            {saving ? t("saving") : deal ? t("saveChanges") : t("createDeal")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
