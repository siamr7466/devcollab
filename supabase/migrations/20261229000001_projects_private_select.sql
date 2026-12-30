-- Projects are visible only to their owner and to invited members.
--
-- Before this migration the rule was "Public readable projects" USING (true),
-- so every visitor (logged in or not) could read every project.
--
-- Run this in the Supabase SQL Editor (or with `supabase db push`).

BEGIN;

-- Remove every current SELECT policy on public.projects so that no old
-- permissive rule can keep projects public.
DO $$
DECLARE
    pol record;
BEGIN
    FOR pol IN
        SELECT policyname
        FROM pg_policies
        WHERE schemaname = 'public'
          AND tablename = 'projects'
          AND cmd = 'SELECT'
    LOOP
        EXECUTE format('DROP POLICY IF EXISTS %I ON public.projects', pol.policyname);
    END LOOP;
END $$;

-- Helper: is the current user an invited member of the project?
-- SECURITY DEFINER so the check does not depend on the caller's own
-- project_members policy. Stable + fixed search_path for safety.
CREATE OR REPLACE FUNCTION public.is_project_member(p_project_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.project_members
        WHERE project_id = p_project_id
          AND user_id = auth.uid()
    );
$$;

REVOKE ALL ON FUNCTION public.is_project_member(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_project_member(UUID) TO authenticated;

-- Owner or invited member can read the project.
CREATE POLICY "Owner and members can read project"
    ON public.projects
    FOR SELECT
    TO authenticated
    USING (
        auth.uid() = user_id
        OR public.is_project_member(id)
    );

-- Keep write rules limited to the owner (re-create to be explicit).
DROP POLICY IF EXISTS "User can insert projects" ON public.projects;
DROP POLICY IF EXISTS "User can update own projects" ON public.projects;
DROP POLICY IF EXISTS "User can delete own projects" ON public.projects;

CREATE POLICY "User can insert projects"
    ON public.projects
    FOR INSERT
    TO authenticated
    WITH CHECK (auth.uid() = user_id);

CREATE POLICY "User can update own projects"
    ON public.projects
    FOR UPDATE
    TO authenticated
    USING (auth.uid() = user_id)
    WITH CHECK (auth.uid() = user_id);

CREATE POLICY "User can delete own projects"
    ON public.projects
    FOR DELETE
    TO authenticated
    USING (auth.uid() = user_id);

COMMIT;
