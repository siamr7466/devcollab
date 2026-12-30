import React, { createContext, useContext, useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { InviteDecline, Message, ProjectInvite } from '../types';
import { AnimatePresence, motion } from 'motion/react';
import { Bell, X } from 'lucide-react';
import { useAuth } from './AuthContext';
import { useToast } from './ToastContext';
import {
  mergeNotifications,
  mergeAllNotifications,
  countUnread,
  isNotificationForUser,
  NotificationItem,
} from '../lib/notificationRules';

interface NotificationContextType {
  unreadCount: number;
  markAllRead: () => void;
  recentRequests: Message[];
  items: NotificationItem[];
  pendingInvites: ProjectInvite[];
  targetMessageId: string | null;
  setTargetMessageId: (id: string | null) => void;
  respondToInvite: (invite: ProjectInvite, accept: boolean) => Promise<void>;
  refreshInvites: () => void;
}

const NotificationContext = createContext<NotificationContextType | undefined>(undefined);

const MAX_LIST = 20;

export const NotificationProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { profile } = useAuth();
  const { toast } = useToast();
  const [unreadCount, setUnreadCount] = useState(0);
  const [toasts, setToasts] = useState<Message[]>([]);
  const [recentRequests, setRecentRequests] = useState<Message[]>([]);
  const [pendingInvites, setPendingInvites] = useState<ProjectInvite[]>([]);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [targetMessageId, setTargetMessageId] = useState<string | null>(null);
  const userProjectsRef = React.useRef<Set<string>>(new Set());
  const ownedProjectsRef = React.useRef<Set<string>>(new Set());

  const getLastRead = () => localStorage.getItem('lastReadNotifications') || new Date(0).toISOString();

  useEffect(() => {
    const handleTokenExpired = () => {
      toast.error('GitHub token expired. Please reconnect your GitHub account.');
    };
    window.addEventListener('github-token-expired', handleTokenExpired);
    return () => window.removeEventListener('github-token-expired', handleTokenExpired);
  }, [toast]);

  useEffect(() => {
    if (!profile) return;

    let cancelled = false;

    // Fetch the project ids the user owns or is an accepted member of
    const fetchUserProjects = async () => {
      const [{ data: owned }, { data: member }] = await Promise.all([
        supabase.from('projects').select('id').eq('user_id', profile.id),
        supabase
          .from('project_members')
          .select('project_id')
          .eq('user_id', profile.id)
          .eq('status', 'accepted'),
      ]);

      const p = new Set<string>();
      const ownedSet = new Set<string>();
      owned?.forEach(r => { p.add(r.id); ownedSet.add(r.id); });
      member?.forEach(r => p.add(r.project_id));
      userProjectsRef.current = p;
      ownedProjectsRef.current = ownedSet;
      return p;
    };

    // One list and one count. Both use the same source of truth:
    // help requests from other people, project updates in the user's projects
    // from other people, and pending project invites for this user.
    const fetchNotifications = async (projectIds: Set<string>) => {
      const lastRead = getLastRead();

      // Help requests from other people
      const { data: helpRequests, error: helpError } = await supabase
        .from('messages')
        .select('*, profile:profiles(*)')
        .eq('is_help_request', true)
        .neq('sender_id', profile.id)
        .order('created_at', { ascending: false })
        .limit(MAX_LIST);

      if (helpError) console.error('Error fetching help requests:', helpError);

      // Project updates from other people in my projects
      let projectUpdates: Message[] = [];
      const projectIdList = Array.from(projectIds);
      if (projectIdList.length > 0) {
        const { data: updates, error: updatesError } = await supabase
          .from('messages')
          .select('*, profile:profiles(*)')
          .in('channel_id', projectIdList)
          .neq('sender_id', profile.id)
          .order('created_at', { ascending: false })
          .limit(MAX_LIST);

        if (updatesError) console.error('Error fetching project updates:', updatesError);
        projectUpdates = (updates || []) as Message[];
      }

      // Pending project invites for me, with the project and the inviter.
      const { data: inviteRows, error: inviteError } = await supabase
        .from('project_members')
        .select('project_id, user_id, joined_at, status, project:projects(*, profile:profiles!projects_leader_id_fkey(*))')
        .eq('user_id', profile.id)
        .eq('status', 'pending');

      if (inviteError) console.error('Error fetching project invites:', inviteError);
      const invites = ((inviteRows || []) as unknown as ProjectInvite[]).filter(i => i.project);

      // Declined invites on my projects. Only owners can read invite_declines,
      // so query only the projects I own. This avoids RLS errors for non-owners.
      const ownedProjectIds = Array.from(ownedProjectsRef.current);
      const { data: declineRows, error: declineError } = ownedProjectIds.length > 0
        ? await supabase
            .from('invite_declines')
            .select('*, profile:profiles(*), project:projects(id, title)')
            .in('project_id', ownedProjectIds)
            .order('created_at', { ascending: false })
            .limit(MAX_LIST)
        : { data: [], error: null };

      if (declineError) console.error('Error fetching invite declines:', declineError);
      const declines = (declineRows || []) as unknown as InviteDecline[];

      if (cancelled) return;

      const merged = mergeNotifications([(helpRequests || []) as Message[], projectUpdates], MAX_LIST);
      setRecentRequests(merged);
      setPendingInvites(invites);
      const all = mergeAllNotifications(merged, invites, MAX_LIST, declines);
      setItems(all);

      // Unread count comes from the same list, so the count always matches the badges
      setUnreadCount(countUnread(all, lastRead));
    };

    const reload = async () => {
      const projectIds = await fetchUserProjects();
      if (!cancelled) await fetchNotifications(projectIds);
    };

    reload();

    // Listen for new messages (help requests & project updates)
    const channel = supabase.channel('public:messages')
      .on('postgres_changes', {
        event: 'INSERT',
        schema: 'public',
        table: 'messages'
      }, async (payload) => {
        const newMessage = payload.new as Message;

        // Only notify for other people's help requests or project updates in my projects
        if (!isNotificationForUser(newMessage, profile.id, userProjectsRef.current)) return;

        // Fetch the sender's profile for the toast
        const { data: senderProfile } = await supabase
          .from('profiles')
          .select('*')
          .eq('id', newMessage.sender_id)
          .single();

        if (cancelled) return;

        if (senderProfile) {
          newMessage.profile = senderProfile;
        }

        // Add to the list (drop duplicates)
        setRecentRequests(prev => {
          if (prev.some(m => m.id === newMessage.id)) return prev;
          return [newMessage, ...prev].slice(0, MAX_LIST);
        });

        setItems(prev => {
          const id = `msg:${newMessage.id}`;
          if (prev.some(item => item.id === id)) return prev;
          const nextItem: NotificationItem = { kind: 'message', id, created_at: newMessage.created_at, message: newMessage };
          return [nextItem, ...prev].slice(0, MAX_LIST);
        });

        // Increment unread count only if it is newer than last read
        if (newMessage.created_at > getLastRead()) {
          setUnreadCount(prev => prev + 1);
        }

        // Show toast only for project updates, not for help requests.
        // Help requests are silent: they appear in the notification list
        // and badge, but do not pop up.
        if (!newMessage.is_help_request) {
          setToasts(prev => [...prev, newMessage]);

          // Auto remove toast after 5s
          setTimeout(() => {
            setToasts(prev => prev.filter(t => t.id !== newMessage.id));
          }, 5000);
        }
      })
      .subscribe();

    // Listen for new invites sent to me (INSERT on project_members for my user id)
    const inviteChannel = supabase
      .channel(`invites:${profile.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'project_members', filter: `user_id=eq.${profile.id}` },
        () => {
          reload();
        }
      )
      .subscribe();

    // Listen for declined invites on my projects. Realtime applies the RLS rule,
    // so only the owner of the project gets the event.
    const declineChannel = supabase
      .channel(`declines:${profile.id}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'invite_declines' },
        async (payload) => {
          const row = payload.new as InviteDecline;
          const [{ data: decliner }, { data: proj }] = await Promise.all([
            supabase.from('profiles').select('*').eq('id', row.user_id).single(),
            supabase.from('projects').select('id, title').eq('id', row.project_id).single(),
          ]);

          if (cancelled) return;

          const decline: InviteDecline = { ...row, profile: decliner || undefined, project: proj || undefined };
          setItems(prev => {
            const id = `decline:${row.id}`;
            if (prev.some(i => i.id === id)) return prev;
            const nextItem: NotificationItem = { kind: 'decline', id, created_at: row.created_at, decline };
            return [nextItem, ...prev].slice(0, MAX_LIST);
          });

          if (row.created_at > getLastRead()) {
            setUnreadCount(prev => prev + 1);
          }

          toast.info(`@${decliner?.username || 'A developer'} declined the invite to ${proj?.title || 'your project'}.`);
        }
      )
      .subscribe();

    return () => {
      cancelled = true;
      supabase.removeChannel(channel);
      supabase.removeChannel(inviteChannel);
      supabase.removeChannel(declineChannel);
    };
  }, [profile, toast]);

  const markAllRead = () => {
    localStorage.setItem('lastReadNotifications', new Date().toISOString());
    setUnreadCount(0);
  };

  const respondToInvite = async (invite: ProjectInvite, accept: boolean) => {
    if (!profile) return;

    const { error } = accept
      ? await supabase
          .from('project_members')
          .update({ status: 'accepted' })
          .eq('project_id', invite.project_id)
          .eq('user_id', profile.id)
          .eq('status', 'pending')
      : await supabase
          .from('project_members')
          .delete()
          .eq('project_id', invite.project_id)
          .eq('user_id', profile.id)
          .eq('status', 'pending');

    if (error) {
      console.error('Invite response failed:', error);
      throw error;
    }

    if (!accept) {
      // Tell the project owner that the invite was declined.
      // A failed notice must not block the decline.
      const { error: declineError } = await supabase.from('invite_declines').insert({
        project_id: invite.project_id,
        user_id: profile.id,
      });
      if (declineError) console.error('Invite decline notice failed:', declineError);
    }

    // Refresh the list right away, so the badge and the panel update together.
    setPendingInvites(prev => prev.filter(i => i.project_id !== invite.project_id));
    setItems(prev => prev.filter(item => !(item.kind === 'invite' && item.invite.project_id === invite.project_id)));
    setUnreadCount(prev => Math.max(0, prev - 1));

    if (accept) {
      // Say hello in the project chat, so the team sees who joined.
      // This also sends the "joined" popup to the other members (see the
      // messages listener above). A failed greeting must not block the accept.
      const { error: greetError } = await supabase.from('messages').insert({
        channel_id: invite.project_id,
        sender_id: profile.id,
        content: '👋 Joined the project',
        type: 'text',
      });
      if (greetError) console.error('Join greeting failed:', greetError);

      const [{ data: owned }, { data: member }] = await Promise.all([
        supabase.from('projects').select('id').eq('user_id', profile.id),
        supabase.from('project_members').select('project_id').eq('user_id', profile.id).eq('status', 'accepted'),
      ]);
      const p = new Set<string>();
      owned?.forEach(r => p.add(r.id));
      member?.forEach(r => p.add(r.project_id));
      userProjectsRef.current = p;
    }
  };

  const refreshInvites = () => {
    if (!profile) return;
    supabase
      .from('project_members')
      .select('project_id, user_id, joined_at, status, project:projects(*, profile:profiles!projects_leader_id_fkey(*))')
      .eq('user_id', profile.id)
      .eq('status', 'pending')
      .then(({ data }) => {
        if (!data) return;
        const invites = (data as unknown as ProjectInvite[]).filter(i => i.project);
        setPendingInvites(invites);
        setItems(prev => {
          const messages = prev
            .filter(i => i.kind === 'message')
            .map(i => (i as Extract<NotificationItem, { kind: 'message' }>).message);
          const declines = prev
            .filter(i => i.kind === 'decline')
            .map(i => (i as Extract<NotificationItem, { kind: 'decline' }>).decline);
          return mergeAllNotifications(messages, invites, MAX_LIST, declines);
        });
      });
  };

  const removeToast = (id: string) => {
    setToasts(prev => prev.filter(t => t.id !== id));
  };

  return (
    <NotificationContext.Provider
      value={{
        unreadCount,
        markAllRead,
        recentRequests,
        items,
        pendingInvites,
        targetMessageId,
        setTargetMessageId,
        respondToInvite,
        refreshInvites,
      }}
    >
      {children}

      {/* Toast Container */}
      <div className="fixed top-20 right-4 z-50 flex flex-col gap-3 w-96 pointer-events-none">
        <AnimatePresence>
          {toasts.map(toast => {
            const text = toast.content || '';
            const header = text.split('\n')[0];

            return (
              <motion.div
                key={toast.id}
                initial={{ opacity: 0, x: 50, scale: 0.9 }}
                animate={{ opacity: 1, x: 0, scale: 1 }}
                exit={{ opacity: 0, scale: 0.9, transition: { duration: 0.2 } }}
                className="bg-card/95 backdrop-blur-md border border-emerald-500/30 rounded-2xl p-5 shadow-2xl pointer-events-auto relative overflow-hidden"
              >
                <div className="absolute top-0 left-0 w-1.5 h-full bg-emerald-500"></div>
                <button
                  onClick={() => removeToast(toast.id)}
                  className="absolute top-3 right-3 text-text-muted hover:text-text-primary transition-colors"
                >
                  <X size={16} />
                </button>

                <div className="flex flex-col gap-4">
                  <div className="flex items-center gap-2">
                    <div className={`${toast.is_help_request ? 'bg-emerald-500/20 text-emerald-500' : 'bg-brand-500/20 text-brand-500'} p-1.5 rounded-full`}>
                      <Bell size={14} />
                    </div>
                    <span className={`text-xs font-bold uppercase tracking-wider ${toast.is_help_request ? 'text-emerald-500' : 'text-brand-500'}`}>
                      {toast.is_help_request ? 'New Brief Received' : 'Project Update'}
                    </span>
                  </div>

                  <div className="flex items-start gap-3">
                    <div className="w-10 h-10 rounded-full bg-surface border border-border overflow-hidden shrink-0">
                      <img src={toast.profile?.avatar_url || `https://api.dicebear.com/7.x/avataaars/svg?seed=${toast.profile?.username}`} alt="" className="w-full h-full object-cover" />
                    </div>
                    <div className="flex flex-col flex-1">
                      <span className="text-sm font-bold text-text-primary line-clamp-2 leading-tight mb-1">
                        {header}
                      </span>
                      <span className="text-xs text-text-secondary">
                        By {toast.profile?.username || 'someone'}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between mt-1">
                    <span className="text-xs text-text-muted">Just now</span>
                    <button
                      onClick={() => removeToast(toast.id)}
                      className={`text-xs font-bold text-white px-4 py-2 rounded-full transition-colors shadow-sm ${toast.is_help_request ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-brand-600 hover:bg-brand-700'}`}
                    >
                      {toast.is_help_request ? 'View Brief' : 'View Update'}
                    </button>
                  </div>
                </div>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>
    </NotificationContext.Provider>
  );
};

export const useNotifications = () => {
  const context = useContext(NotificationContext);
  if (context === undefined) {
    throw new Error('useNotifications must be used within a NotificationProvider');
  }
  return context;
};
