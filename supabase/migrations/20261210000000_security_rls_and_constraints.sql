-- ====================================================================
-- Migration: Harden RLS Policies, Role Escalation Guards & Status Check
-- ====================================================================

-- 1. Allow 'pending_analysis' in interview_sessions.status
ALTER TABLE public.interview_sessions DROP CONSTRAINT IF EXISTS interview_sessions_status_check;
ALTER TABLE public.interview_sessions
  ADD CONSTRAINT interview_sessions_status_check
  CHECK (status IN ('in-progress', 'pending_analysis', 'analyzing', 'pending-verification', 'completed'));

-- 2. SECURITY DEFINER helper to read caller account_status without RLS recursion
CREATE OR REPLACE FUNCTION public.get_user_account_status()
RETURNS TEXT
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
  SELECT account_status FROM public.users WHERE auth_id = auth.uid() LIMIT 1;
$$;

-- 3. Harden users INSERT / UPDATE policies against self-escalation & self-approval
DROP POLICY IF EXISTS "Users insert own" ON public.users;
CREATE POLICY "Users insert own" ON public.users
  FOR INSERT WITH CHECK (
    auth_id = auth.uid()
    AND role = 'student'
    AND COALESCE(account_status, 'pending') = 'pending'
  );

DROP POLICY IF EXISTS "Users update own or admin update" ON public.users;
CREATE POLICY "Users update own or admin update" ON public.users
  FOR UPDATE
  USING (
    auth_id = auth.uid()
    OR public.get_user_role() = 'administrator'
  )
  WITH CHECK (
    public.get_user_role() = 'administrator'
    OR (
      auth_id = auth.uid()
      AND role = public.get_user_role()
      AND account_status = public.get_user_account_status()
    )
  );

-- 4. Allow administrators alongside lecturers in Session update, and lock expert fields for non-staff
DROP POLICY IF EXISTS "Session update" ON public.interview_sessions;
CREATE POLICY "Session update" ON public.interview_sessions
  FOR UPDATE
  USING (
    user_id = public.get_user_id()
    OR public.get_user_role() IN ('administrator', 'lecturer')
  )
  WITH CHECK (
    user_id = public.get_user_id()
    OR public.get_user_role() IN ('administrator', 'lecturer')
  );

CREATE OR REPLACE FUNCTION public.protect_expert_verification_fields()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NOT NULL
     AND COALESCE(public.get_user_role(), 'student') NOT IN ('administrator', 'lecturer') THEN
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

DROP TRIGGER IF EXISTS trg_protect_expert_verification_fields ON public.interview_sessions;
CREATE TRIGGER trg_protect_expert_verification_fields
  BEFORE UPDATE ON public.interview_sessions
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_expert_verification_fields();

-- 5. Tighten wide-open WITH CHECK (true) INSERT policies & include administrator in staff reads
DROP POLICY IF EXISTS "Insert analysis" ON public.analysis_results;
CREATE POLICY "Insert analysis" ON public.analysis_results
  FOR INSERT WITH CHECK (
    session_id IN (SELECT id FROM public.interview_sessions WHERE user_id = public.get_user_id())
    OR public.get_user_role() IN ('administrator', 'lecturer')
  );

DROP POLICY IF EXISTS "Read own analysis" ON public.analysis_results;
CREATE POLICY "Read own analysis" ON public.analysis_results
  FOR SELECT USING (
    session_id IN (SELECT id FROM public.interview_sessions WHERE user_id = public.get_user_id())
    OR public.get_user_role() IN ('administrator', 'lecturer')
  );

DROP POLICY IF EXISTS "Insert recs" ON public.ai_recommendations;
CREATE POLICY "Insert recs" ON public.ai_recommendations
  FOR INSERT WITH CHECK (
    session_id IN (SELECT id FROM public.interview_sessions WHERE user_id = public.get_user_id())
    OR public.get_user_role() IN ('administrator', 'lecturer')
  );

DROP POLICY IF EXISTS "Read own recs" ON public.ai_recommendations;
CREATE POLICY "Read own recs" ON public.ai_recommendations
  FOR SELECT USING (
    session_id IN (SELECT id FROM public.interview_sessions WHERE user_id = public.get_user_id())
    OR public.get_user_role() IN ('administrator', 'lecturer')
  );

DROP POLICY IF EXISTS "Insert logs" ON public.conversation_logs;
CREATE POLICY "Insert logs" ON public.conversation_logs
  FOR INSERT WITH CHECK (
    session_id IN (SELECT id FROM public.interview_sessions WHERE user_id = public.get_user_id())
    OR public.get_user_role() IN ('administrator', 'lecturer')
  );

DROP POLICY IF EXISTS "Read own logs" ON public.conversation_logs;
CREATE POLICY "Read own logs" ON public.conversation_logs
  FOR SELECT USING (
    session_id IN (SELECT id FROM public.interview_sessions WHERE user_id = public.get_user_id())
    OR public.get_user_role() IN ('administrator', 'lecturer')
  );

DROP POLICY IF EXISTS "System can insert notifications" ON public.notifications;
CREATE POLICY "System can insert notifications" ON public.notifications
  FOR INSERT WITH CHECK (
    user_id = public.get_user_id()
    OR public.get_user_role() IN ('administrator', 'lecturer')
  );
