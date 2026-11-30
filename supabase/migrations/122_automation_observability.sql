-- 122_automation_observability.sql
-- Additive and idempotent indexes for the automation operations dashboard.
-- No data is rewritten and the Hermes execution contract is unchanged.

CREATE INDEX IF NOT EXISTS idx_automations_account_updated
  ON automations (account_id, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_automation_logs_account_status_created
  ON automation_logs (account_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_automation_logs_automation_status_created
  ON automation_logs (automation_id, status, created_at DESC);
