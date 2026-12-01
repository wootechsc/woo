-- Per-instance history import window. NULL means the default window.
ALTER TABLE public.whatsapp_channels
  ADD COLUMN IF NOT EXISTS import_from timestamptz,
  ADD COLUMN IF NOT EXISTS import_to timestamptz;
