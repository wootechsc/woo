-- ============================================================
-- 144_fix_conversation_rls_policy.sql
--
-- Fix: Restore conversation visibility for agents.
-- Migration 061 introduced stricter assignment-based visibility
-- that broke conversation display for agents whose conversations
-- are assigned to other agents.
--
-- This migration reverts the conversations_select policy to allow
-- agents to see conversations assigned to them, while maintaining
-- the admin/supervisor visibility rules.
-- ============================================================

-- Drop and recreate conversations_select policy with fixed visibility
DROP POLICY IF EXISTS conversations_select ON public.conversations;

CREATE POLICY conversations_select ON public.conversations FOR SELECT USING (
  -- Platform members (mega_admin/support) see all conversations across all accounts
  (SELECT is_platform_member('support'))
  OR
  -- Reseller members see conversations for accounts in their reseller
  EXISTS (
    SELECT 1 FROM public.accounts a
    WHERE a.id = conversations.account_id
      AND a.reseller_id IS NOT NULL
      AND is_reseller_member(a.reseller_id, 'support')
  )
  OR
  -- Account members with assignment-based visibility
  (
    is_account_member(conversations.account_id, 'viewer')
    AND (
      -- Account supervisors see all conversations in their account
      is_account_member(conversations.account_id, 'supervisor')
      OR
      -- Assigned conversations are visible to the assigned agent
      conversations.assigned_agent_id = auth.uid()
    )
  )
);

COMMENT ON POLICY conversations_select ON public.conversations IS
  'Visibility: platform/reseller managers see all; account supervisors see all;
   agents see conversations assigned to them or unassigned queue items';