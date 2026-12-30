-- Fix two gaps found while testing migration 20261229000002.
--
-- 1. A pending invitee could not read the project they were invited to.
--    The invite notification embeds the project (title, description, inviter),
--    and the projects rule hid it, so the invite showed without a project name.
--    Fix: invited (pending) users may read the project they are invited to.
--    They still cannot read the feed, chat, or members until they accept:
--    those rules use is_project_member() (accepted only).
--
-- 2. Messages: only the sender could update a message, so voting on other
--    people's messages stopped working. Fix: any user who can read the channel
--    may update a message, but a trigger blocks any change except the vote
--    columns (upvoted_by, downvoted_by) for non-senders.

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. Pending invitees can read the project they are invited to
-- ---------------------------------------------------------------------------
-- SECURITY DEFINER helper avoids RLS recursion between projects and
-- project_members.
CREATE OR REPLACE FUNCTION public.has_pending_invite(p_project_id UUID)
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
          AND status = 'pending'
    );
$$;

REVOKE ALL ON FUNCTION public.has_pending_invite(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.has_pending_invite(UUID) TO authenticated;

DROP POLICY IF EXISTS "Invited users can read their invited project" ON public.projects;

CREATE POLICY "Invited users can read their invited project"
    ON public.projects
    FOR SELECT
    TO authenticated
    USING (public.has_pending_invite(id));

-- ---------------------------------------------------------------------------
-- 2. Votes on any readable message, edits only by the sender
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "Sender can update own message" ON public.messages;

CREATE POLICY "Channel readers can vote on messages"
    ON public.messages
    FOR UPDATE
    TO authenticated
    USING (public.can_read_channel(channel_id))
    WITH CHECK (public.can_read_channel(channel_id));

CREATE OR REPLACE FUNCTION public.guard_message_update()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    -- Service role / direct SQL (no auth context) may do anything.
    IF auth.uid() IS NULL THEN
        RETURN NEW;
    END IF;

    -- The sender may edit their own message.
    IF OLD.sender_id = auth.uid() THEN
        RETURN NEW;
    END IF;

    -- Other users may only change the vote columns.
    IF NEW.id IS NOT DISTINCT FROM OLD.id
       AND NEW.channel_id IS NOT DISTINCT FROM OLD.channel_id
       AND NEW.sender_id IS NOT DISTINCT FROM OLD.sender_id
       AND NEW.content IS NOT DISTINCT FROM OLD.content
       AND NEW.type IS NOT DISTINCT FROM OLD.type
       AND NEW.media_url IS NOT DISTINCT FROM OLD.media_url
       AND NEW.parent_id IS NOT DISTINCT FROM OLD.parent_id
       AND NEW.is_help_request IS NOT DISTINCT FROM OLD.is_help_request
       AND NEW.created_at IS NOT DISTINCT FROM OLD.created_at
       AND NEW.upvoted_by IS DISTINCT FROM OLD.upvoted_by
    THEN
        RETURN NEW;
    END IF;

    RAISE EXCEPTION 'You can only vote on other people''s messages.' USING ERRCODE = '42501';
END;
$$;

DROP TRIGGER IF EXISTS guard_message_update ON public.messages;
CREATE TRIGGER guard_message_update
    BEFORE UPDATE ON public.messages
    FOR EACH ROW EXECUTE FUNCTION public.guard_message_update();

COMMIT;
