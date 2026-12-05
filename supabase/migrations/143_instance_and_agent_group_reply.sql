-- ============================================================
-- 143_instance_and_agent_group_reply.sql
--
-- Permite configurar por instância (whatsapp_channels) e por agente
-- (ai_agent_presets) a opção "Não responder dentro de grupos" (ignore_groups).
-- Padrão: TRUE (não responde em grupos por segurança, podendo ser desativado).
-- ============================================================

ALTER TABLE public.whatsapp_channels
  ADD COLUMN IF NOT EXISTS ignore_groups BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE public.ai_agent_presets
  ADD COLUMN IF NOT EXISTS ignore_groups BOOLEAN NOT NULL DEFAULT true;
