-- Notify the project owner when an invited user declines the invite.
--
-- A declined invite row is deleted from project_members, so nothing is left to
-- read. This table keeps a small record for the owner, and Realtime sends the
-- new row to the owner so the app can show a popup right away.
--
-- Rules:
--  * a logged-in user may add a row only for their own user id (their decline)
--  * only the owner of that project may read the rows
--  * Realtime applies the same read rule, so only the owner gets the event

BEGIN;

CREATE TABLE IF NOT EXISTS public.invite_declines (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id UUID NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS invite_declines_project_idx
    ON public.invite_declines (project_id, created_at DESC);

ALTER TABLE public.invite_declines ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users record their own declined invite" ON public.invite_declines;
CREATE POLICY "Users record their own declined invite"
    ON public.invite_declines
    FOR INSERT
    TO authenticated
    WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "Project owner reads declined invites" ON public.invite_declines;
CREATE POLICY "Project owner reads declined invites"
    ON public.invite_declines
    FOR SELECT
    TO authenticated
    USING (public.is_project_owner(project_id));

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime'
          AND schemaname = 'public'
          AND tablename = 'invite_declines'
    ) THEN
        ALTER PUBLICATION supabase_realtime ADD TABLE public.invite_declines;
    END IF;
END $$;

COMMIT;
