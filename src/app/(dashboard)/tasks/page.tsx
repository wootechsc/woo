"use client";

import { useCallback, useEffect, useState } from "react";
import { ModuleGate } from "@/components/layout/module-gate";
import { createClient } from "@/lib/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { fetchAccountMembers } from "@/lib/account/members";
import type { Contact, Deal, Profile, Task } from "@/types";
import {
  Calendar,
  CheckSquare,
  ClipboardList,
  Clock,
  Loader2,
  Phone,
  Plus,
  Trash2,
  User,
  Briefcase,
} from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { ptBR, enUS } from "date-fns/locale";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { useTranslations } from "next-intl";
import { getAppLocale } from "@/lib/i18n/translate";

import {
  createTask,
  deleteTask,
  setTaskStatus,
  type TaskPriority,
} from "@/lib/tasks/tasks";

type Filter = "all" | "pending" | "done";
type TaskType = "Follow-up" | "Ligação" | "WhatsApp" | "Reunião" | "E-mail";

const TASK_TYPES: { value: TaskType; label: string }[] = [
  { value: "Follow-up", label: "📌 Follow-up" },
  { value: "WhatsApp", label: "💬 WhatsApp" },
  { value: "Ligação", label: "📞 Ligação" },
  { value: "Reunião", label: "🤝 Reunião" },
  { value: "E-mail", label: "✉️ E-mail" },
];

const DATE_LOCALE = getAppLocale() === "pt-BR" ? ptBR : enUS;

const PRIORITY_BADGE: Record<TaskPriority, string> = {
  low: "border-border bg-muted text-muted-foreground",
  normal: "border-primary/30 bg-primary/10 text-primary",
  high: "border-destructive/30 bg-destructive/10 text-destructive",
};

function toLocalInputValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function TasksPageContent() {
  const t = useTranslations("Tasks");
  const { accountId } = useAuth();
  const supabase = createClient();

  const [tasks, setTasks] = useState<Task[] | null>(null);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [deals, setDeals] = useState<Deal[]>([]);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [error, setError] = useState<string | null>(null);

  const [filter, setFilter] = useState<Filter>("all");

  // Centered Popup Form State
  const [formOpen, setFormOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [taskType, setTaskType] = useState<TaskType>("Follow-up");
  const [dueAt, setDueAt] = useState("");
  const [priority, setPriority] = useState<TaskPriority>("normal");
  const [contactId, setContactId] = useState("");
  const [dealId, setDealId] = useState("");
  const [assignedTo, setAssignedTo] = useState("");
  const [notes, setNotes] = useState("");
  const [creating, setCreating] = useState(false);

  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!accountId) return;
    const { data, error: fetchErr } = await supabase
      .from("tasks")
      .select("*")
      .eq("account_id", accountId)
      .order("created_at", { ascending: false })
      .limit(200);
    if (fetchErr) {
      setError(fetchErr.message);
      return;
    }
    setTasks((data ?? []) as Task[]);
  }, [accountId, supabase]);

  useEffect(() => {
    load();
  }, [load]);

  // Load supporting contacts, deals and team members
  useEffect(() => {
    if (!accountId) return;
    let cancelled = false;
    (async () => {
      const [c, d, p, visibleMembers] = await Promise.all([
        supabase.from("contacts").select("id, name, phone, company").order("name").limit(200),
        supabase.from("deals").select("id, title, value, currency, status").eq("status", "open").order("created_at", { ascending: false }).limit(100),
        supabase.from("profiles").select("id, user_id, full_name, email").order("full_name"),
        fetchAccountMembers(),
      ]);
      if (cancelled) return;
      setContacts((c.data ?? []) as Contact[]);
      setDeals((d.data ?? []) as Deal[]);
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
  }, [accountId, supabase]);

  // Realtime — a colleague creating / completing a task shows up live.
  useEffect(() => {
    const channel = supabase
      .channel("tasks-page")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "tasks" },
        (payload) => {
          if (payload.eventType === "INSERT") {
            const row = payload.new as Task;
            setTasks((prev) => {
              if (!prev) return [row];
              if (prev.some((x) => x.id === row.id)) return prev;
              return [row, ...prev];
            });
          } else if (payload.eventType === "UPDATE") {
            const row = payload.new as Task;
            setTasks((prev) =>
              prev?.map((x) => (x.id === row.id ? { ...x, ...row } : x)) ?? prev,
            );
          } else if (payload.eventType === "DELETE") {
            const oldRow = payload.old as Partial<Task>;
            setTasks((prev) => prev?.filter((x) => x.id !== oldRow.id) ?? prev);
          }
        },
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [supabase]);

  const handleToggle = useCallback(
    async (task: Task) => {
      if (!accountId) return;
      const next: Task["status"] = task.status === "done" ? "pending" : "done";
      setBusyId(task.id);
      setTasks((prev) =>
        prev?.map((x) =>
          x.id === task.id
            ? { ...x, status: next, completed_at: next === "done" ? new Date().toISOString() : null }
            : x,
        ) ?? prev,
      );
      const ok = await setTaskStatus(supabase, {
        accountId,
        taskId: task.id,
        status: next,
      });
      setBusyId(null);
      if (!ok) {
        toast.error(t("updateFailed"));
        setTasks((prev) =>
          prev?.map((x) => (x.id === task.id ? { ...x, status: task.status } : x)) ?? prev,
        );
      }
    },
    [accountId, supabase, t],
  );

  const handleDelete = useCallback(
    async (task: Task) => {
      if (!accountId) return;
      setBusyId(task.id);
      const removed = task;
      setTasks((prev) => prev?.filter((x) => x.id !== task.id) ?? prev);
      const ok = await deleteTask(supabase, { accountId, taskId: task.id });
      setBusyId(null);
      if (!ok) {
        setTasks((prev) => (prev ? [...prev, removed] : [removed]));
        toast.error(t("deleteFailed"));
      }
    },
    [accountId, supabase, t],
  );

  const resetForm = () => {
    setTitle("");
    setTaskType("Follow-up");
    setDueAt("");
    setPriority("normal");
    setContactId("");
    setDealId("");
    setAssignedTo("");
    setNotes("");
  };

  const applyQuickDue = (hoursFromNow: number, fixedHour?: number) => {
    const d = new Date();
    if (fixedHour !== undefined) {
      d.setDate(d.getDate() + Math.ceil(hoursFromNow / 24));
      d.setHours(fixedHour, 0, 0, 0);
    } else {
      d.setTime(d.getTime() + hoursFromNow * 60 * 60 * 1000);
    }
    setDueAt(toLocalInputValue(d));
  };

  const handleCreate = useCallback(async () => {
    if (!accountId) return;
    const { data } = await supabase.auth.getUser();
    const user = data.user ?? null;
    if (!user) return;

    const cleanTitle = title.trim();
    const formattedTitle =
      taskType && !cleanTitle.startsWith("[")
        ? `[${taskType}] ${cleanTitle}`
        : cleanTitle;

    setCreating(true);
    try {
      const created = await createTask(supabase, {
        accountId,
        userId: user.id,
        title: formattedTitle.slice(0, 120),
        notes: notes.trim() || null,
        dueAt: dueAt ? new Date(dueAt).toISOString() : null,
        priority,
        contactId: contactId || null,
        dealId: dealId || null,
        assignedTo: assignedTo || null,
      });
      if (created.id) {
        resetForm();
        setFormOpen(false);
        toast.success(t("createdToast"));
        load();
      }
    } catch (err) {
      toast.error((err as { message?: string }).message ?? t("createFailed"));
    } finally {
      setCreating(false);
    }
  }, [accountId, supabase, title, taskType, notes, dueAt, priority, contactId, dealId, assignedTo, t, load]);

  const visibleTasks =
    tasks?.filter((task) => {
      if (filter === "pending") return task.status === "pending";
      if (filter === "done") return task.status === "done";
      return true;
    }) ?? [];

  const pendingCount = tasks?.filter((x) => x.status === "pending").length ?? 0;
  const doneCount = tasks?.filter((x) => x.status === "done").length ?? 0;
  const overdueCount =
    tasks?.filter(
      (x) =>
        x.status === "pending" &&
        !!x.due_at &&
        new Date(x.due_at).getTime() < Date.now(),
    ).length ?? 0;

  const contactById = new Map(contacts.map((c) => [c.id, c]));
  const dealById = new Map(deals.map((d) => [d.id, d]));
  const profileByUserId = new Map(profiles.map((p) => [p.user_id, p]));

  if (error) {
    return (
      <div className="flex h-64 flex-col items-center justify-center gap-2">
        <p className="text-sm text-destructive">{error}</p>
        <Button variant="outline" onClick={() => window.location.reload()}>
          {t("retry")}
        </Button>
      </div>
    );
  }

  if (tasks === null) {
    return (
      <div className="flex h-64 items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-foreground">{t("title")}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{t("description")}</p>
        </div>
        <Button
          onClick={() => {
            resetForm();
            setFormOpen(true);
          }}
          className="bg-primary text-primary-foreground hover:bg-primary/90"
        >
          <Plus className="mr-1 h-4 w-4" />
          {t("newTask")}
        </Button>
      </div>

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="rounded-xl border border-border bg-card p-3.5">
          <p className="text-xs text-muted-foreground">Total de Tarefas</p>
          <p className="mt-1 text-2xl font-bold text-foreground">{tasks.length}</p>
        </div>
        <div className="rounded-xl border border-border bg-card p-3.5">
          <p className="text-xs text-muted-foreground">Pendentes</p>
          <p className="mt-1 text-2xl font-bold text-primary">{pendingCount}</p>
        </div>
        <div className="rounded-xl border border-border bg-card p-3.5">
          <p className="text-xs text-muted-foreground">Atrasadas</p>
          <p className="mt-1 text-2xl font-bold text-destructive">{overdueCount}</p>
        </div>
        <div className="rounded-xl border border-border bg-card p-3.5">
          <p className="text-xs text-muted-foreground">Concluídas</p>
          <p className="mt-1 text-2xl font-bold text-emerald-600">{doneCount}</p>
        </div>
      </div>

      {/* Centered Task Creation Popup Modal */}
      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto p-6">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-lg">
              <ClipboardList className="h-5 w-5 text-primary" />
              Nova Tarefa / Follow-up Comercial
            </DialogTitle>
            <DialogDescription>
              Agende uma atividade vinculada a um contato ou negócio e atribua ao responsável.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="sm:col-span-2 space-y-1.5">
                <Label className="text-xs text-muted-foreground">{t("titleLabel")} *</Label>
                <Input
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Ex: Retornar proposta comercial enviada no WhatsApp"
                  className="bg-background border-border text-foreground"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">Tipo de Atividade</Label>
                <select
                  value={taskType}
                  onChange={(e) => setTaskType(e.target.value as TaskType)}
                  className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm text-foreground"
                >
                  {TASK_TYPES.map((tt) => (
                    <option key={tt.value} value={tt.value}>
                      {tt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">{t("dueLabel")}</Label>
                <Input
                  type="datetime-local"
                  value={dueAt}
                  onChange={(e) => setDueAt(e.target.value)}
                  className="bg-background border-border text-foreground"
                />
                <div className="flex flex-wrap gap-1.5 pt-1">
                  <button
                    type="button"
                    onClick={() => applyQuickDue(2)}
                    className="rounded-md border border-border bg-muted/50 px-2 py-0.5 text-[11px] hover:bg-muted"
                  >
                    Hoje +2h
                  </button>
                  <button
                    type="button"
                    onClick={() => applyQuickDue(24, 9)}
                    className="rounded-md border border-border bg-muted/50 px-2 py-0.5 text-[11px] hover:bg-muted"
                  >
                    Amanhã 09:00
                  </button>
                  <button
                    type="button"
                    onClick={() => applyQuickDue(72, 10)}
                    className="rounded-md border border-border bg-muted/50 px-2 py-0.5 text-[11px] hover:bg-muted"
                  >
                    Em 3 dias
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">{t("priorityLabel")}</Label>
                <select
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as TaskPriority)}
                  className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm text-foreground"
                >
                  <option value="low">{t("priority.low")}</option>
                  <option value="normal">{t("priority.normal")}</option>
                  <option value="high">{t("priority.high")}</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 rounded-xl border border-border/70 bg-muted/20 p-3.5">
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground flex items-center gap-1">
                  <Phone className="h-3 w-3 text-primary" /> Contato (opcional)
                </Label>
                <select
                  value={contactId}
                  onChange={(e) => setContactId(e.target.value)}
                  className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs text-foreground"
                >
                  <option value="">Nenhum contato vinculado</option>
                  {contacts.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name || c.phone} {c.company ? `(${c.company})` : ""}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground flex items-center gap-1">
                  <Briefcase className="h-3 w-3 text-primary" /> Negócio (opcional)
                </Label>
                <select
                  value={dealId}
                  onChange={(e) => setDealId(e.target.value)}
                  className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs text-foreground"
                >
                  <option value="">Nenhum negócio vinculado</option>
                  {deals.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.title}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground flex items-center gap-1">
                  <User className="h-3 w-3 text-primary" /> Responsável
                </Label>
                <select
                  value={assignedTo}
                  onChange={(e) => setAssignedTo(e.target.value)}
                  className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs text-foreground"
                >
                  <option value="">Eu mesmo / Não atribuído</option>
                  {profiles.map((p) => (
                    <option key={p.id} value={p.user_id}>
                      {p.full_name || p.email}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">Notas / Roteiro da Tarefa</Label>
              <Textarea
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Detalhes do que precisa ser feito, objeções do cliente, link da reunião..."
                className="bg-background border-border text-foreground"
              />
            </div>
          </div>

          <DialogFooter className="pt-2">
            <Button
              variant="outline"
              onClick={() => setFormOpen(false)}
              className="border-border text-muted-foreground hover:bg-muted"
            >
              {t("cancel")}
            </Button>
            <Button
              onClick={handleCreate}
              disabled={creating || !title.trim()}
              className="bg-primary text-primary-foreground hover:bg-primary/90"
            >
              {creating ? <Loader2 className="h-4 w-4 animate-spin mr-1.5" /> : null}
              {t("createBtn")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Status filter */}
      <div className="flex items-center gap-2">
        {(["all", "pending", "done"] as const).map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => setFilter(f)}
            className={cn(
              "rounded-full border px-3 py-1 text-xs font-medium transition-colors",
              filter === f
                ? "border-primary/40 bg-primary/10 text-primary"
                : "border-border bg-card text-muted-foreground hover:bg-muted",
            )}
          >
            {t(`filter.${f}`)}
            {f === "pending" && pendingCount > 0 ? ` (${pendingCount})` : null}
          </button>
        ))}
      </div>

      {visibleTasks.length === 0 ? (
        <div className="flex h-48 flex-col items-center justify-center rounded-xl border border-dashed border-border bg-muted/40">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary/10">
            <ClipboardList className="h-6 w-6 text-primary" />
          </div>
          <p className="mt-3 text-sm font-medium text-foreground">
            {filter === "all" ? t("emptyTitle") : t("emptyFiltered")}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">{t("emptyDesc")}</p>
        </div>
      ) : (
        <ul className="space-y-2">
          {visibleTasks.map((task) => {
            const isDone = task.status === "done";
            const overdue =
              !isDone &&
              !!task.due_at &&
              new Date(task.due_at).getTime() < Date.now();
            const linkedContact = task.contact_id ? contactById.get(task.contact_id) : undefined;
            const linkedDeal = task.deal_id ? dealById.get(task.deal_id) : undefined;
            const assignee = task.assigned_to ? profileByUserId.get(task.assigned_to) : undefined;

            return (
              <li
                key={task.id}
                className={cn(
                  "flex items-start gap-3 rounded-xl border p-4 transition-colors",
                  isDone ? "border-border bg-card/50" : "border-border bg-card",
                )}
              >
                <Checkbox
                  className="mt-0.5"
                  checked={isDone}
                  disabled={busyId === task.id}
                  onCheckedChange={() => handleToggle(task)}
                  aria-label={t("toggleDone")}
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    {isDone ? <CheckSquare className="h-4 w-4 text-primary" /> : null}
                    <span
                      className={cn(
                        "truncate text-sm font-medium",
                        isDone ? "text-muted-foreground line-through" : "text-foreground",
                      )}
                    >
                      {task.title}
                    </span>
                    <span
                      className={cn(
                        "inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider",
                        PRIORITY_BADGE[task.priority],
                      )}
                    >
                      {t(`priority.${task.priority}`)}
                    </span>
                    {overdue && (
                      <span className="text-[11px] font-medium text-destructive">
                        {t("overdue")}
                      </span>
                    )}
                  </div>
                  {task.notes ? (
                    <p className="mt-1 text-xs text-muted-foreground line-clamp-2">
                      {task.notes}
                    </p>
                  ) : null}
                  <div className="mt-1.5 flex flex-wrap items-center gap-3 text-[11px] text-muted-foreground">
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="h-3 w-3" />
                      {task.due_at
                        ? t("due", {
                            when: formatDistanceToNow(new Date(task.due_at), {
                              addSuffix: true,
                              locale: DATE_LOCALE,
                            }),
                          })
                        : t("noDue")}
                    </span>
                    {linkedContact && (
                      <span className="inline-flex items-center gap-1 rounded bg-muted px-1.5 py-0.5 text-foreground">
                        <Phone className="h-3 w-3 text-primary" />
                        {linkedContact.name || linkedContact.phone}
                      </span>
                    )}
                    {linkedDeal && (
                      <span className="inline-flex items-center gap-1 rounded bg-muted px-1.5 py-0.5 text-foreground">
                        <Briefcase className="h-3 w-3 text-primary" />
                        {linkedDeal.title}
                      </span>
                    )}
                    {assignee && (
                      <span className="inline-flex items-center gap-1">
                        <User className="h-3 w-3" />
                        {assignee.full_name || assignee.email}
                      </span>
                    )}
                    <span className="inline-flex items-center gap-1 opacity-75">
                      <Clock className="h-3 w-3" />
                      {formatDistanceToNow(new Date(task.created_at), {
                        addSuffix: true,
                        locale: DATE_LOCALE,
                      })}
                    </span>
                  </div>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={busyId === task.id}
                  onClick={() => handleDelete(task)}
                  className="text-muted-foreground hover:text-destructive"
                  aria-label={t("deleteTask")}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

export default function TasksPage() {
  return (
    <ModuleGate moduleCode="tasks">
      <TasksPageContent />
    </ModuleGate>
  );
}
