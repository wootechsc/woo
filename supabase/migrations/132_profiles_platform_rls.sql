-- Ensure authenticated users can always read their own profile, including
-- platform members whose account context is still being resolved.
DROP POLICY IF EXISTS "Users can view own profile" ON public.profiles;
DROP POLICY IF EXISTS profiles_select ON public.profiles;
CREATE POLICY profiles_select ON public.profiles
  FOR SELECT
  USING (
    auth.uid() = user_id
    OR is_account_member(account_id)
    OR is_platform_member('mega_admin')
  );
