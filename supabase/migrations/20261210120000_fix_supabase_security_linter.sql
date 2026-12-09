-- ============================================================================
-- Migration: Fix Supabase Database & Storage Security Linter Findings
-- Fixes:
--   - 0010_security_definer_view (public.system_usage_stats)
--   - 0011_function_search_path_mutable (public.get_user_id)
--   - 0025_public_bucket_allows_listing (storage.objects "Public read cv")
--   - 0028_anon_security_definer_function_executable (4 functions)
--   - 0029_authenticated_security_definer_function_executable (4 functions)
-- ============================================================================

-- 1. Fix Security Definer View on public.system_usage_stats
ALTER VIEW public.system_usage_stats SET (security_invoker = true);
REVOKE ALL ON public.system_usage_stats FROM PUBLIC, anon;
GRANT SELECT ON public.system_usage_stats TO authenticated;

-- 2. Fix Public Bucket Allows Listing on bucket 'cv'
-- Public buckets serve direct URLs without needing a broad SELECT listing policy.
DROP POLICY IF EXISTS "Public read cv" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated upload cv" ON storage.objects;
CREATE POLICY "Authenticated upload cv" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'cv'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

-- 3. Move SECURITY DEFINER RLS helpers & trigger into non-exposed private schema
CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA private TO authenticated;

CREATE OR REPLACE FUNCTION private.get_user_id()
RETURNS UUID
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
  SELECT id FROM public.users WHERE auth_id = auth.uid() LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION private.get_user_role()
RETURNS TEXT
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
  SELECT role FROM public.users WHERE auth_id = auth.uid() LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION private.get_user_account_status()
RETURNS TEXT
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
  SELECT account_status FROM public.users WHERE auth_id = auth.uid() LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION private.protect_expert_verification_fields()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NOT NULL
     AND COALESCE(private.get_user_role(), 'student') NOT IN ('administrator', 'lecturer') THEN
    IF NEW.is_verified_by_expert IS DISTINCT FROM OLD.is_verified_by_expert
       OR NEW.expert_feedback IS DISTINCT FROM OLD.expert_feedback
       OR NEW.expert_id IS DISTINCT FROM OLD.expert_id
       OR NEW.expert_scores IS DISTINCT FROM OLD.expert_scores
       OR (NEW.status = 'completed' AND OLD.status IS DISTINCT FROM 'completed') THEN
      RAISE EXCEPTION 'Insufficient privileges to modify expert verification fields or completed status';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.get_user_id() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.get_user_id() TO authenticated;

REVOKE ALL ON FUNCTION private.get_user_role() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.get_user_role() TO authenticated;

REVOKE ALL ON FUNCTION private.get_user_account_status() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.get_user_account_status() TO authenticated;

REVOKE ALL ON FUNCTION private.protect_expert_verification_fields() FROM PUBLIC, anon, authenticated;

-- 4. Point trigger on interview_sessions to private.protect_expert_verification_fields()
DROP TRIGGER IF EXISTS trg_protect_expert_verification_fields ON public.interview_sessions;
CREATE TRIGGER trg_protect_expert_verification_fields
  BEFORE UPDATE ON public.interview_sessions
  FOR EACH ROW
  EXECUTE FUNCTION private.protect_expert_verification_fields();

-- 5. Recreate all RLS policies using private.* helpers and explicit TO authenticated scope

-- users
DROP POLICY IF EXISTS "Users view own or admin views all" ON public.users;
DROP POLICY IF EXISTS "Dean read access to users" ON public.users;
DROP POLICY IF EXISTS "Users insert own" ON public.users;
DROP POLICY IF EXISTS "Admin insert users" ON public.users;
DROP POLICY IF EXISTS "Users update own or admin update" ON public.users;

CREATE POLICY "Users view own or admin views all" ON public.users
  FOR SELECT TO authenticated
  USING (
    auth_id = auth.uid()
    OR private.get_user_role() IN ('administrator', 'lecturer', 'dean')
  );

CREATE POLICY "Users insert own" ON public.users
  FOR INSERT TO authenticated
  WITH CHECK (
    auth_id = auth.uid()
    AND role = 'student'
    AND COALESCE(account_status, 'pending') = 'pending'
  );

CREATE POLICY "Admin insert users" ON public.users
  FOR INSERT TO authenticated
  WITH CHECK (private.get_user_role() = 'administrator');

CREATE POLICY "Users update own or admin update" ON public.users
  FOR UPDATE TO authenticated
  USING (
    auth_id = auth.uid()
    OR private.get_user_role() = 'administrator'
  )
  WITH CHECK (
    private.get_user_role() = 'administrator'
    OR (
      auth_id = auth.uid()
      AND role = private.get_user_role()
      AND account_status = private.get_user_account_status()
    )
  );

-- student_profiles
DROP POLICY IF EXISTS "Profile select" ON public.student_profiles;
DROP POLICY IF EXISTS "Dean read access to student_profiles" ON public.student_profiles;
DROP POLICY IF EXISTS "Profile insert" ON public.student_profiles;
DROP POLICY IF EXISTS "Profile update" ON public.student_profiles;

CREATE POLICY "Profile select" ON public.student_profiles
  FOR SELECT TO authenticated
  USING (
    user_id = private.get_user_id()
    OR private.get_user_role() IN ('administrator', 'lecturer', 'dean')
  );

CREATE POLICY "Profile insert" ON public.student_profiles
  FOR INSERT TO authenticated
  WITH CHECK (user_id = private.get_user_id());

CREATE POLICY "Profile update" ON public.student_profiles
  FOR UPDATE TO authenticated
  USING (user_id = private.get_user_id())
  WITH CHECK (user_id = private.get_user_id());

-- interview_sessions
DROP POLICY IF EXISTS "Session select" ON public.interview_sessions;
DROP POLICY IF EXISTS "Dean read access to interview_sessions" ON public.interview_sessions;
DROP POLICY IF EXISTS "Session insert" ON public.interview_sessions;
DROP POLICY IF EXISTS "Session update" ON public.interview_sessions;

CREATE POLICY "Session select" ON public.interview_sessions
  FOR SELECT TO authenticated
  USING (
    user_id = private.get_user_id()
    OR private.get_user_role() IN ('administrator', 'lecturer', 'dean')
  );

CREATE POLICY "Session insert" ON public.interview_sessions
  FOR INSERT TO authenticated
  WITH CHECK (user_id = private.get_user_id());

CREATE POLICY "Session update" ON public.interview_sessions
  FOR UPDATE TO authenticated
  USING (
    user_id = private.get_user_id()
    OR private.get_user_role() IN ('administrator', 'lecturer')
  )
  WITH CHECK (
    user_id = private.get_user_id()
    OR private.get_user_role() IN ('administrator', 'lecturer')
  );

-- conversation_logs
DROP POLICY IF EXISTS "Read own logs" ON public.conversation_logs;
DROP POLICY IF EXISTS "Dean read access to conversation_logs" ON public.conversation_logs;
DROP POLICY IF EXISTS "Insert logs" ON public.conversation_logs;

CREATE POLICY "Read own logs" ON public.conversation_logs
  FOR SELECT TO authenticated
  USING (
    session_id IN (SELECT id FROM public.interview_sessions WHERE user_id = private.get_user_id())
    OR private.get_user_role() IN ('administrator', 'lecturer', 'dean')
  );

CREATE POLICY "Insert logs" ON public.conversation_logs
  FOR INSERT TO authenticated
  WITH CHECK (
    session_id IN (SELECT id FROM public.interview_sessions WHERE user_id = private.get_user_id())
    OR private.get_user_role() IN ('administrator', 'lecturer')
  );

-- analysis_results
DROP POLICY IF EXISTS "Read own analysis" ON public.analysis_results;
DROP POLICY IF EXISTS "Dean read access to analysis_results" ON public.analysis_results;
DROP POLICY IF EXISTS "Insert analysis" ON public.analysis_results;

CREATE POLICY "Read own analysis" ON public.analysis_results
  FOR SELECT TO authenticated
  USING (
    session_id IN (SELECT id FROM public.interview_sessions WHERE user_id = private.get_user_id())
    OR private.get_user_role() IN ('administrator', 'lecturer', 'dean')
  );

CREATE POLICY "Insert analysis" ON public.analysis_results
  FOR INSERT TO authenticated
  WITH CHECK (
    session_id IN (SELECT id FROM public.interview_sessions WHERE user_id = private.get_user_id())
    OR private.get_user_role() IN ('administrator', 'lecturer')
  );

-- ai_recommendations
DROP POLICY IF EXISTS "Read own recs" ON public.ai_recommendations;
DROP POLICY IF EXISTS "Dean read access to ai_recommendations" ON public.ai_recommendations;
DROP POLICY IF EXISTS "Insert recs" ON public.ai_recommendations;

CREATE POLICY "Read own recs" ON public.ai_recommendations
  FOR SELECT TO authenticated
  USING (
    session_id IN (SELECT id FROM public.interview_sessions WHERE user_id = private.get_user_id())
    OR private.get_user_role() IN ('administrator', 'lecturer', 'dean')
  );

CREATE POLICY "Insert recs" ON public.ai_recommendations
  FOR INSERT TO authenticated
  WITH CHECK (
    session_id IN (SELECT id FROM public.interview_sessions WHERE user_id = private.get_user_id())
    OR private.get_user_role() IN ('administrator', 'lecturer')
  );

-- user_feedbacks
DROP POLICY IF EXISTS "Read feedback" ON public.user_feedbacks;
DROP POLICY IF EXISTS "Insert own feedback" ON public.user_feedbacks;

CREATE POLICY "Read feedback" ON public.user_feedbacks
  FOR SELECT TO authenticated
  USING (
    user_id = private.get_user_id()
    OR private.get_user_role() IN ('administrator', 'lecturer', 'dean')
  );

CREATE POLICY "Insert own feedback" ON public.user_feedbacks
  FOR INSERT TO authenticated
  WITH CHECK (user_id = private.get_user_id());

-- notifications
DROP POLICY IF EXISTS "Users can read own notifications" ON public.notifications;
DROP POLICY IF EXISTS "Users can update own notifications" ON public.notifications;
DROP POLICY IF EXISTS "System can insert notifications" ON public.notifications;

CREATE POLICY "Users can read own notifications" ON public.notifications
  FOR SELECT TO authenticated
  USING (user_id = private.get_user_id());

CREATE POLICY "Users can update own notifications" ON public.notifications
  FOR UPDATE TO authenticated
  USING (user_id = private.get_user_id())
  WITH CHECK (user_id = private.get_user_id());

CREATE POLICY "System can insert notifications" ON public.notifications
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = private.get_user_id()
    OR private.get_user_role() IN ('administrator', 'lecturer')
  );

-- interview_categories (public read reference data; staff writes)
DROP POLICY IF EXISTS "Manage categories" ON public.interview_categories;
DROP POLICY IF EXISTS "Update categories" ON public.interview_categories;
DROP POLICY IF EXISTS "Delete categories" ON public.interview_categories;

CREATE POLICY "Manage categories" ON public.interview_categories
  FOR INSERT TO authenticated
  WITH CHECK (private.get_user_role() IN ('administrator', 'lecturer'));

CREATE POLICY "Update categories" ON public.interview_categories
  FOR UPDATE TO authenticated
  USING (private.get_user_role() IN ('administrator', 'lecturer'))
  WITH CHECK (private.get_user_role() IN ('administrator', 'lecturer'));

CREATE POLICY "Delete categories" ON public.interview_categories
  FOR DELETE TO authenticated
  USING (private.get_user_role() = 'administrator');

-- question_banks (public read reference data; staff writes)
DROP POLICY IF EXISTS "Manage questions" ON public.question_banks;
DROP POLICY IF EXISTS "Update questions" ON public.question_banks;
DROP POLICY IF EXISTS "Delete questions" ON public.question_banks;

CREATE POLICY "Manage questions" ON public.question_banks
  FOR INSERT TO authenticated
  WITH CHECK (private.get_user_role() IN ('administrator', 'lecturer'));

CREATE POLICY "Update questions" ON public.question_banks
  FOR UPDATE TO authenticated
  USING (private.get_user_role() IN ('administrator', 'lecturer'))
  WITH CHECK (private.get_user_role() IN ('administrator', 'lecturer'));

CREATE POLICY "Delete questions" ON public.question_banks
  FOR DELETE TO authenticated
  USING (private.get_user_role() IN ('administrator', 'lecturer'));

-- scoring_criteria (public read reference data; admin writes)
DROP POLICY IF EXISTS "Manage criteria" ON public.scoring_criteria;
DROP POLICY IF EXISTS "Update criteria" ON public.scoring_criteria;
DROP POLICY IF EXISTS "Delete criteria" ON public.scoring_criteria;

CREATE POLICY "Manage criteria" ON public.scoring_criteria
  FOR INSERT TO authenticated
  WITH CHECK (private.get_user_role() = 'administrator');

CREATE POLICY "Update criteria" ON public.scoring_criteria
  FOR UPDATE TO authenticated
  USING (private.get_user_role() = 'administrator')
  WITH CHECK (private.get_user_role() = 'administrator');

CREATE POLICY "Delete criteria" ON public.scoring_criteria
  FOR DELETE TO authenticated
  USING (private.get_user_role() = 'administrator');

-- system_settings (public read config; admin writes)
DROP POLICY IF EXISTS "Staff manage system_settings" ON public.system_settings;
CREATE POLICY "Staff manage system_settings" ON public.system_settings
  FOR ALL TO authenticated
  USING (private.get_user_role() = 'administrator')
  WITH CHECK (private.get_user_role() = 'administrator');

-- 6. Drop old SECURITY DEFINER functions from public schema (strictly without CASCADE)
DROP FUNCTION IF EXISTS public.get_user_id();
DROP FUNCTION IF EXISTS public.get_user_role();
DROP FUNCTION IF EXISTS public.get_user_account_status();
DROP FUNCTION IF EXISTS public.protect_expert_verification_fields();
