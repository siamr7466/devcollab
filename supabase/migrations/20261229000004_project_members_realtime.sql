-- Make the project_members table send live changes.
--
-- Why: without this, an invited user does not see a new invitation until they
-- reload the page, and the project owner's team list does not change when
-- someone accepts, declines, leaves, or is removed.
--
-- Realtime still applies the project_members RLS rules, so a user only gets
-- rows they are allowed to read.
--  * invited user: own row (user_id = auth.uid())
--  * project owner: all rows of their projects
--  * accepted members: member rows of their projects
--
-- REPLICA IDENTITY FULL lets Realtime check RLS on DELETE events too (when a
-- user leaves, declines, or is removed).

BEGIN;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime'
          AND schemaname = 'public'
          AND tablename = 'project_members'
    ) THEN
        ALTER PUBLICATION supabase_realtime ADD TABLE public.project_members;
    END IF;
END $$;

ALTER TABLE public.project_members REPLICA IDENTITY FULL;

COMMIT;
