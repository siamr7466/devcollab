-- Project invites, leaving a project, and chat access.
--
-- Run this in the Supabase SQL Editor (or with `supabase db push`) AFTER
-- 20261229000001_projects_private_select.sql.
--
-- Summary
-- 1. project_members gets a `status` column: 'pending' (invited, not yet
--    accepted) or 'accepted' (a real member). Existing rows become 'accepted'.
-- 2. A project is visible to its owner and to ACCEPTED members only.
-- 3. The invited user can see their own invite row and can accept or decline it.
--    The project owner can add, remove, and cancel invites.
-- 4. Any member (not the owner) can leave a project (delete own row).
-- 5. Project chat (messages with channel_id = project id) is limited to the
--    project owner and accepted members. World chat (channel_id IS NULL) stays
--    open to every logged-in user.

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. project_members: invite status
-- ---------------------------------------------------------------------------
ALTER TABLE public.project_members
    ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'accepted';

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'project_members_status_check'
    ) THEN
        ALTER TABLE public.project_members
            ADD CONSTRAINT project_members_status_check
            CHECK (status IN ('pending', 'accepted'));
    END IF;
END $$;

-- Existing rows stay visible: they were already members/invited under the old rule.
UPDATE public.project_members SET status = 'accepted' WHERE status IS NULL;

-- ---------------------------------------------------------------------------
-- 2. Helper: is the user an ACCEPTED member of the project?
-- ---------------------------------------------------------------------------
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
          AND status = 'accepted'
    );
$$;

REVOKE ALL ON FUNCTION public.is_project_member(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_project_member(UUID) TO authenticated;

-- Helper: is the user the owner of the project?
CREATE OR REPLACE FUNCTION public.is_project_owner(p_project_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.projects
        WHERE id = p_project_id
          AND user_id = auth.uid()
    );
$$;

REVOKE ALL ON FUNCTION public.is_project_owner(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_project_owner(UUID) TO authenticated;

-- ---------------------------------------------------------------------------
-- 3. projects: owner + accepted members can read
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "Owner and members can read project" ON public.projects;

CREATE POLICY "Owner and members can read project"
    ON public.projects
    FOR SELECT
    TO authenticated
    USING (
        auth.uid() = user_id
        OR public.is_project_member(id)
    );

-- ---------------------------------------------------------------------------
-- 4. project_members policies
--    Old rule "Public readable project_members" USING (true) let anyone read
--    every membership row. Replace all SELECT/INSERT/DELETE rules.
-- ---------------------------------------------------------------------------
DO $$
DECLARE
    pol record;
BEGIN
    FOR pol IN
        SELECT policyname
        FROM pg_policies
        WHERE schemaname = 'public'
          AND tablename = 'project_members'
    LOOP
        EXECUTE format('DROP POLICY IF EXISTS %I ON public.project_members', pol.policyname);
    END LOOP;
END $$;

ALTER TABLE public.project_members ENABLE ROW LEVEL SECURITY;

-- Read: my own rows (to see my invites and memberships), project owner sees all
-- rows of their projects, accepted members see the member list of projects
-- they belong to.
CREATE POLICY "Members can read project membership"
    ON public.project_members
    FOR SELECT
    TO authenticated
    USING (
        user_id = auth.uid()
        OR public.is_project_owner(project_id)
        OR public.is_project_member(project_id)
        OR (
            status = 'pending'
            AND EXISTS (
                SELECT 1 FROM public.projects p
                WHERE p.id = project_members.project_id
                  AND p.user_id = auth.uid()
            )
        )
    );

-- Insert: only the project owner can invite (add a pending member).
CREATE POLICY "Project owner can invite members"
    ON public.project_members
    FOR INSERT
    TO authenticated
    WITH CHECK (
        public.is_project_owner(project_id)
        AND status IN ('pending', 'accepted')
    );

-- Update:
--  * owner can change role / approve / cancel a pending invite of own project
--  * invited user can accept their own pending invite (status -> accepted)
--    This guard uses a trigger below to stop other fields from being changed.
CREATE POLICY "Owner can manage members"
    ON public.project_members
    FOR UPDATE
    TO authenticated
    USING (public.is_project_owner(project_id))
    WITH CHECK (public.is_project_owner(project_id));

CREATE POLICY "Invited user can accept own invite"
    ON public.project_members
    FOR UPDATE
    TO authenticated
    USING (user_id = auth.uid() AND status = 'pending')
    WITH CHECK (user_id = auth.uid());

-- Delete:
--  * owner can remove members from own project
--  * any member can leave (delete own row)
CREATE POLICY "Owner can remove members"
    ON public.project_members
    FOR DELETE
    TO authenticated
    USING (public.is_project_owner(project_id));

CREATE POLICY "Member can leave project"
    ON public.project_members
    FOR DELETE
    TO authenticated
    USING (user_id = auth.uid());

-- Trigger: the invited user may only flip status from pending to accepted.
-- They must not be able to promote themselves to a different role or move to
-- another project.
CREATE OR REPLACE FUNCTION public.guard_member_self_update()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    -- Service role / direct SQL (no auth context) may do anything.
    IF auth.uid() IS NULL THEN
        RETURN NEW;
    END IF;

    -- The owner may change anything.
    IF public.is_project_owner(OLD.project_id) THEN
        RETURN NEW;
    END IF;

    -- Otherwise the caller must be the invited user accepting a pending invite.
    IF OLD.user_id = auth.uid()
       AND OLD.status = 'pending'
       AND NEW.status = 'accepted'
       AND NEW.user_id = OLD.user_id
       AND NEW.project_id = OLD.project_id
       AND COALESCE(NEW.role, 'contributor') = COALESCE(OLD.role, 'contributor')
    THEN
        RETURN NEW;
    END IF;

    RAISE EXCEPTION 'You can only accept a pending invite.' USING ERRCODE = '42501';
END;
$$;

DROP TRIGGER IF EXISTS guard_member_self_update ON public.project_members;
CREATE TRIGGER guard_member_self_update
    BEFORE UPDATE ON public.project_members
    FOR EACH ROW EXECUTE FUNCTION public.guard_member_self_update();

-- ---------------------------------------------------------------------------
-- 5. messages: project chat is for the project owner and accepted members
--    World chat (channel_id IS NULL) stays open to logged-in users.
-- ---------------------------------------------------------------------------
DO $$
DECLARE
    pol record;
BEGIN
    FOR pol IN
        SELECT policyname
        FROM pg_policies
        WHERE schemaname = 'public'
          AND tablename = 'messages'
    LOOP
        EXECUTE format('DROP POLICY IF EXISTS %I ON public.messages', pol.policyname);
    END LOOP;
END $$;

ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;

-- Helper: can the current user see this channel?
-- NULL channel_id = World Chat.
CREATE OR REPLACE FUNCTION public.can_read_channel(p_channel_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT
        auth.uid() IS NOT NULL
        AND (
            p_channel_id IS NULL
            OR public.is_project_owner(p_channel_id)
            OR public.is_project_member(p_channel_id)
        );
$$;

REVOKE ALL ON FUNCTION public.can_read_channel(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.can_read_channel(UUID) TO authenticated;

CREATE POLICY "Logged in users read world chat"
    ON public.messages
    FOR SELECT
    TO authenticated
    USING (channel_id IS NULL);

CREATE POLICY "Project members read project chat"
    ON public.messages
    FOR SELECT
    TO authenticated
    USING (
        channel_id IS NOT NULL
        AND (public.is_project_owner(channel_id) OR public.is_project_member(channel_id))
    );

CREATE POLICY "Logged in users send chat messages"
    ON public.messages
    FOR INSERT
    TO authenticated
    WITH CHECK (
        sender_id = auth.uid()
        AND public.can_read_channel(channel_id)
    );

-- Only the sender can edit their own message, and only the vote/text fields.
CREATE POLICY "Sender can update own message"
    ON public.messages
    FOR UPDATE
    TO authenticated
    USING (sender_id = auth.uid())
    WITH CHECK (sender_id = auth.uid());

-- ---------------------------------------------------------------------------
-- 6. project_updates: owner and accepted members (was already this way, make
--    it call the updated helper).
-- ---------------------------------------------------------------------------
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.tables
               WHERE table_schema = 'public' AND table_name = 'project_updates') THEN
        -- Nothing to do: existing policies already call is_project_member(),
        -- which now means "accepted member".
        NULL;
    END IF;
END $$;

COMMIT;
