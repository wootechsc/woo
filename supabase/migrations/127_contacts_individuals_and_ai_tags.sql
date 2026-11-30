-- Contacts are individual WhatsApp identities only. Remove legacy groups;
-- conversations cascade through contacts and all related messages are removed.
DELETE FROM public.contacts WHERE phone LIKE '%@g.us';

-- Canonical Brazilian WhatsApp numbers always include the ninth digit.
DROP INDEX IF EXISTS public.idx_contacts_account_phone_normalized;
UPDATE public.contacts
SET phone = '55' || substring(regexp_replace(phone, '\D', '', 'g') FROM 3 FOR 2) || '9' || substring(regexp_replace(phone, '\D', '', 'g') FROM 5)
WHERE regexp_replace(phone, '\D', '', 'g') ~ '^55[0-9]{10}$'
  AND substring(regexp_replace(phone, '\D', '', 'g') FROM 5 FOR 1) <> '9';

SELECT public.merge_duplicate_contacts();
CREATE UNIQUE INDEX IF NOT EXISTS idx_contacts_account_phone_normalized
  ON public.contacts (account_id, phone_normalized) WHERE phone_normalized <> '';

CREATE INDEX IF NOT EXISTS idx_contacts_individual_only ON public.contacts(account_id) WHERE phone NOT LIKE '%@g.us';
