'use client';

import { useState, useEffect } from 'react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/hooks/use-auth';
import { addContactTag, deleteContactTag } from '@/lib/contacts/tag-api';
import { toast } from 'sonner';
import type { Contact, Tag, ContactTag } from '@/types';
import {
  findExistingContact,
  isExactMatch,
  isUniqueViolation,
  type ExistingContact,
} from '@/lib/contacts/dedupe';
import { normalizeBrazilianWhatsappPhone, parseInternationalPhone } from '@/lib/whatsapp/phone-utils';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Loader2, AlertTriangle, User, Building2, Tag as TagIcon } from 'lucide-react';
import { useTranslations } from 'next-intl';

interface ContactFormProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  contact?: Contact | null;
  contactTags?: ContactTag[];
  onSaved: () => void;
  /** Open an existing contact's detail view — used by the duplicate
   *  notice to jump to the contact that already owns this number. */
  onViewExisting?: (contactId: string) => void;
}

export function ContactForm({
  open,
  onOpenChange,
  contact,
  contactTags = [],
  onSaved,
  onViewExisting,
}: ContactFormProps) {
  const t = useTranslations('Contacts.form');
  const supabase = createClient();
  const { accountId } = useAuth();
  const isEdit = !!contact;

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [company, setCompany] = useState('');
  const [roleTitle, setRoleTitle] = useState('');
  const [cnpj, setCnpj] = useState('');
  const [cityState, setCityState] = useState('');
  const [origin, setOrigin] = useState('Manual');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  // Duplicate-phone detection for NEW contacts. `exact` (same digits)
  // hard-blocks the save; a fuzzy trunk-variant match only warns. The
  // DB unique index (migration 022) is the real backstop — this is the
  // friendly heads-up before we get there.
  const [dupMatch, setDupMatch] = useState<
    { contact: ExistingContact; exact: boolean } | null
  >(null);
  const [checkingDup, setCheckingDup] = useState(false);

  const [tags, setTags] = useState<Tag[]>([]);
  const [selectedTagIds, setSelectedTagIds] = useState<string[]>([]);
  const [loadingTags, setLoadingTags] = useState(false);

  useEffect(() => {
    if (open) {
      setName(contact?.name ?? '');
      setPhone(contact?.phone ?? '');
      setEmail(contact?.email ?? '');
      setCompany(contact?.company ?? '');
      setRoleTitle('');
      setCnpj('');
      setCityState('');
      setOrigin('Manual');
      setNotes('');
      setSelectedTagIds(contactTags.map((ct) => ct.tag_id));
      setDupMatch(null);
      fetchTags();
    }
  }, [open, contact]);

  // Look up an existing contact with this number (new contacts only).
  // Runs on blur so we don't query on every keystroke.
  async function checkDuplicate() {
    if (isEdit || !accountId) return;
    const value = phone.trim();
    if (!value) {
      setDupMatch(null);
      return;
    }
    setCheckingDup(true);
    try {
      const existing = await findExistingContact(supabase, accountId, value);
      setDupMatch(
        existing
          ? { contact: existing, exact: isExactMatch(existing, value) }
          : null,
      );
    } finally {
      setCheckingDup(false);
    }
  }

  async function fetchTags() {
    setLoadingTags(true);
    const { data } = await supabase
      .from('tags')
      .select('*')
      .order('name');
    if (data) setTags(data);
    setLoadingTags(false);
  }

  function toggleTag(tagId: string) {
    setSelectedTagIds((prev) =>
      prev.includes(tagId)
        ? prev.filter((id) => id !== tagId)
        : [...prev, tagId]
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();

    if (!phone.trim()) {
      toast.error(t('phoneRequired'));
      return;
    }

    // A number typed here must carry its country code (leading `+`):
    // "4155551212" reads as a US number to the person typing it but is
    // delivered to +41 (Switzerland) by Meta (issue #586). Only checked
    // when the number actually changed — contacts created by the inbound
    // webhook store Meta's digits-only form, and editing their name must
    // not be blocked by a phone the user never touched.
    const phoneChanged = !isEdit || phone.trim() !== (contact?.phone ?? '');
    if (phoneChanged && !parseInternationalPhone(phone)) {
      toast.error(t('phoneNeedsCountryCode'));
      return;
    }

    // Hard-block an exact duplicate on create (the DB unique index is
    // the real backstop; this avoids a round-trip + a raw error toast).
    if (!isEdit && dupMatch?.exact) {
      toast.error(t('toastConflict'));
      return;
    }

    setSaving(true);
    const canonicalPhone = normalizeBrazilianWhatsappPhone(phone);

    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      const user = session?.user;
      if (!user) throw new Error(t('notAuthenticated'));
      if (!accountId) throw new Error(t('notLinkedToAccount'));

      let contactId = contact?.id;

      if (isEdit && contactId) {
        const { error } = await supabase
          .from('contacts')
          .update({
            name: name.trim() || null,
            phone: canonicalPhone,
            email: email.trim() || null,
            company: company.trim() || null,
            updated_at: new Date().toISOString(),
          })
          .eq('id', contactId);
        if (error) throw error;
      } else {
        const { data, error } = await supabase
          .from('contacts')
          .insert({
            user_id: user.id,
            account_id: accountId,
            name: name.trim() || null,
            phone: canonicalPhone,
            email: email.trim() || null,
            company: company.trim() || null,
          })
          .select('id')
          .single();
        if (error) throw error;
        contactId = data.id;

        // A contact only becomes visible on the Pipeline board through a
        // `deals` row. Keep manual registration consistent with funnel/API
        // ingestion by creating the initial open deal in the account's
        // first pipeline and first stage.
        if (contactId) {
          const { data: pipeline } = await supabase
            .from('pipelines')
            .select('id, name')
            .eq('account_id', accountId)
            .order('created_at', { ascending: true })
            .limit(1)
            .maybeSingle();

          if (pipeline) {
            const { data: stage } = await supabase
              .from('pipeline_stages')
              .select('id')
              .eq('pipeline_id', pipeline.id)
              .order('position', { ascending: true })
              .limit(1)
              .maybeSingle();

            if (stage) {
              const { data: existingDeal } = await supabase
                .from('deals')
                .select('id')
                .eq('account_id', accountId)
                .eq('contact_id', contactId)
                .eq('pipeline_id', pipeline.id)
                .eq('status', 'open')
                .maybeSingle();

              if (!existingDeal) {
                const { error: dealError } = await supabase.from('deals').insert({
                  account_id: accountId,
                  user_id: user.id,
                  pipeline_id: pipeline.id,
                  stage_id: stage.id,
                  contact_id: contactId,
                  title: `Lead: ${name.trim() || phone.trim()}`,
                  value: 0,
                  currency: 'BRL',
                  origin: `Cadastro manual — ${pipeline.name}`,
                  status: 'open',
                });
                if (dealError) throw dealError;
              }
            }
          }
        }
      }

      // Sync tags & optional enriched note
      if (contactId) {
        const existingTagIds = new Set(contactTags.map((tag) => tag.tag_id));
        const desiredTagIds = new Set(selectedTagIds);
        const toRemove = [...existingTagIds].filter((id) => !desiredTagIds.has(id));
        const toAdd = [...desiredTagIds].filter((id) => !existingTagIds.has(id));

        for (const tagId of toRemove) {
          await deleteContactTag(contactId, tagId);
        }
        for (const tagId of toAdd) {
          await addContactTag(contactId, tagId);
        }

        const extraParts = [
          roleTitle.trim() ? `Cargo: ${roleTitle.trim()}` : '',
          cnpj.trim() ? `CNPJ: ${cnpj.trim()}` : '',
          cityState.trim() ? `Cidade/UF: ${cityState.trim()}` : '',
          !isEdit && origin && origin !== 'Manual' ? `Origem: ${origin}` : '',
          notes.trim() ? `Observações: ${notes.trim()}` : '',
        ].filter(Boolean);

        if (extraParts.length > 0) {
          await supabase.from('contact_notes').insert({
            contact_id: contactId,
            user_id: user.id,
            note_text: extraParts.join('\n'),
          });
        }
      }

      toast.success(isEdit ? t('toastSuccessEdit') : t('toastSuccessAdd'));
      onOpenChange(false);
      onSaved();
    } catch (err: unknown) {
      // The unique index (migration 022) rejects a duplicate phone that
      // slipped past the on-blur check (race, or a format that
      // normalizes equal). Surface it as the friendly duplicate notice
      // and, for new contacts, point the user at the existing record.
      if (isUniqueViolation(err)) {
        toast.error(t('toastConflict'));
        if (!isEdit && accountId) {
          const existing = await findExistingContact(
            supabase,
            accountId,
            phone.trim(),
          );
          if (existing) setDupMatch({ contact: existing, exact: true });
        }
        return;
      }
      const message = err instanceof Error ? err.message : t('toastError');
      toast.error(message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="bg-popover border-border text-popover-foreground sm:max-w-2xl max-h-[90vh] overflow-y-auto p-6">
        <DialogHeader>
          <DialogTitle className="text-lg font-semibold text-popover-foreground flex items-center gap-2">
            <User className="h-5 w-5 text-primary" />
            {isEdit ? t('editTitle') : t('addTitle')}
          </DialogTitle>
          <DialogDescription className="text-muted-foreground">
            {isEdit ? t('editDesc') : t('addDesc')}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-5 pt-2">
          {/* Bloco 1: Identificação e Contato */}
          <div className="rounded-xl border border-border/70 bg-muted/20 p-4 space-y-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
              <User className="h-3.5 w-3.5 text-primary" /> Dados de Contato
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="cf-name" className="text-xs text-muted-foreground">
                  {t('nameLabel')}
                </Label>
                <Input
                  id="cf-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={t('namePlaceholder')}
                  className="bg-background border-border text-foreground"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="cf-phone" className="text-xs text-muted-foreground">
                  {t('phoneLabel')} <span className="text-red-400">*</span>
                </Label>
                <Input
                  id="cf-phone"
                  value={phone}
                  onChange={(e) => {
                    setPhone(e.target.value);
                    if (dupMatch) setDupMatch(null);
                  }}
                  onBlur={checkDuplicate}
                  placeholder={t('phonePlaceholder')}
                  className="bg-background border-border text-foreground"
                />
              </div>

              {dupMatch ? (
                <div
                  className={`sm:col-span-2 flex items-start gap-2 rounded-md border px-2.5 py-2 text-xs ${
                    dupMatch.exact
                      ? 'border-red-500/40 bg-red-500/10 text-red-400'
                      : 'border-amber-500/40 bg-amber-500/10 text-amber-400'
                  }`}
                >
                  <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
                  <div className="space-y-1">
                    <p>{dupMatch.exact ? t('dupExact') : t('dupSimilar')}</p>
                    {onViewExisting && (
                      <button
                        type="button"
                        onClick={() => onViewExisting(dupMatch.contact.id)}
                        className="font-medium underline underline-offset-2 hover:no-underline"
                      >
                        {t('viewExisting', { name: dupMatch.contact.name || dupMatch.contact.phone })}
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <p className="sm:col-span-2 text-[11px] text-muted-foreground -mt-2">
                  {t('phoneHint')}
                </p>
              )}

              <div className="space-y-1.5">
                <Label htmlFor="cf-email" className="text-xs text-muted-foreground">
                  {t('emailLabel')}
                </Label>
                <Input
                  id="cf-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={t('emailPlaceholder')}
                  className="bg-background border-border text-foreground"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="cf-role" className="text-xs text-muted-foreground">
                  Cargo / Função
                </Label>
                <Input
                  id="cf-role"
                  value={roleTitle}
                  onChange={(e) => setRoleTitle(e.target.value)}
                  placeholder="Ex: Diretor Comercial, Sócio"
                  className="bg-background border-border text-foreground"
                />
              </div>
            </div>
          </div>

          {/* Bloco 2: Empresa & Origem */}
          <div className="rounded-xl border border-border/70 bg-muted/20 p-4 space-y-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
              <Building2 className="h-3.5 w-3.5 text-primary" /> Empresa & Origem
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="cf-company" className="text-xs text-muted-foreground">
                  {t('companyLabel')}
                </Label>
                <Input
                  id="cf-company"
                  value={company}
                  onChange={(e) => setCompany(e.target.value)}
                  placeholder={t('companyPlaceholder')}
                  className="bg-background border-border text-foreground"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="cf-cnpj" className="text-xs text-muted-foreground">
                  CNPJ (opcional)
                </Label>
                <Input
                  id="cf-cnpj"
                  value={cnpj}
                  onChange={(e) => setCnpj(e.target.value)}
                  placeholder="00.000.000/0001-91"
                  className="bg-background border-border text-foreground font-mono"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="cf-city" className="text-xs text-muted-foreground">
                  Cidade / UF
                </Label>
                <Input
                  id="cf-city"
                  value={cityState}
                  onChange={(e) => setCityState(e.target.value)}
                  placeholder="Ex: São José - SC"
                  className="bg-background border-border text-foreground"
                />
              </div>

              {!isEdit && (
                <div className="space-y-1.5">
                  <Label htmlFor="cf-origin" className="text-xs text-muted-foreground">
                    Origem do Contato
                  </Label>
                  <select
                    id="cf-origin"
                    value={origin}
                    onChange={(e) => setOrigin(e.target.value)}
                    className="h-9 w-full rounded-md border border-border bg-background px-2.5 text-sm text-foreground"
                  >
                    <option value="Manual">Cadastro Manual</option>
                    <option value="WhatsApp">WhatsApp Inbound</option>
                    <option value="Prospecção B2B">Prospecção B2B / Maps</option>
                    <option value="Campanha">Campanha / Disparo</option>
                    <option value="Indicação">Indicação</option>
                    <option value="Site / Landing Page">Site / Landing Page</option>
                  </select>
                </div>
              )}

              <div className="sm:col-span-2 space-y-1.5">
                <Label htmlFor="cf-notes" className="text-xs text-muted-foreground">
                  Observações Iniciais (salvo no histórico do contato)
                </Label>
                <Textarea
                  id="cf-notes"
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Contexto do lead, interesse, melhor horário para contato..."
                  className="bg-background border-border text-foreground"
                />
              </div>
            </div>
          </div>

          {/* Bloco 3: Tags */}
          <div className="space-y-2">
            <Label className="text-xs text-muted-foreground flex items-center gap-1.5">
              <TagIcon className="h-3.5 w-3.5 text-primary" /> {t('tagsLabel')}
            </Label>
            {loadingTags ? (
              <div className="flex items-center gap-2 text-muted-foreground text-sm">
                <Loader2 className="size-3 animate-spin" />
                {t('loadingTags')}
              </div>
            ) : tags.length === 0 ? (
              <p className="text-xs text-muted-foreground">{t('noTagsAvailable')}</p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {tags.map((tag) => {
                  const selected = selectedTagIds.includes(tag.id);
                  return (
                    <button
                      key={tag.id}
                      type="button"
                      onClick={() => toggleTag(tag.id)}
                      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium transition-colors cursor-pointer ${
                        selected
                          ? 'ring-2 ring-primary ring-offset-1 ring-offset-border'
                          : 'opacity-60 hover:opacity-100'
                      }`}
                      style={{
                        backgroundColor: tag.color + '20',
                        color: tag.color,
                        borderColor: tag.color,
                      }}
                    >
                      {tag.name}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <DialogFooter className="bg-popover border-border pt-3">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              className="border-border text-muted-foreground hover:bg-muted"
            >
              {t('cancel')}
            </Button>
            <Button
              type="submit"
              disabled={saving || checkingDup || (!isEdit && !!dupMatch?.exact)}
              className="bg-primary hover:bg-primary/90 text-primary-foreground"
            >
              {saving && <Loader2 className="size-4 animate-spin mr-1.5" />}
              {isEdit ? t('update') : t('create')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
