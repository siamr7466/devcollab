import React, { useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import { useNotifications } from '../contexts/NotificationContext';
import { useToast } from '../contexts/ToastContext';
import { ProjectInvite } from '../types';
import { Layout, Globe, Search, LogOut, Sun, Moon, Bell, Check, X, Loader2, UserPlus } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

interface NavbarProps {
  onTabChange: (tab: string) => void;
  activeTab: string;
}

export const Navbar: React.FC<NavbarProps> = ({ onTabChange, activeTab }) => {
  const { profile, signOut } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { unreadCount, markAllRead, items, setTargetMessageId, respondToInvite } = useNotifications();
  const { toast } = useToast();
  const [isNotifOpen, setIsNotifOpen] = useState(false);
  const [busyInvite, setBusyInvite] = useState<string | null>(null);

  const handleInvite = async (invite: ProjectInvite, accept: boolean) => {
    if (busyInvite) return;
    setBusyInvite(invite.project_id);
    try {
      await respondToInvite(invite, accept);
      window.dispatchEvent(new Event('devcollab:projects-changed'));
      if (accept) {
        toast.success(`You joined ${invite.project?.title || 'the project'}.`);
        onTabChange('projects');
        setIsNotifOpen(false);
      } else {
        toast.info(`You declined the invite to ${invite.project?.title || 'the project'}.`);
      }
    } catch (err) {
      console.error('Invite response failed:', err);
      toast.error('Could not answer the invite. Please try again.');
    } finally {
      setBusyInvite(null);
    }
  };

  const navItems = [
    { id: 'projects', icon: Layout, label: 'Projects' },
    { id: 'world', icon: Globe, label: 'World' },
    { id: 'search', icon: Search, label: 'Search' },
  ];

  return (
    <>
      {/* Desktop: left icon rail */}
      <aside className="hidden md:flex fixed left-0 top-0 bottom-0 w-[76px] z-50 flex-col items-center py-4 gap-3 bg-surface/80 backdrop-blur-2xl border-r border-border/60 rounded-r-[28px]">
        <div className="w-10 h-10 bg-brand-600 rounded-full flex items-center justify-center font-black text-white italic text-lg shadow-lg shadow-brand-600/30 mb-4" title="DevCollab">
          D
        </div>

        <div className="flex flex-col items-center gap-2.5">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => onTabChange(item.id)}
                className={`rail-pill relative ${
                  active
                    ? 'bg-brand-500/15 text-brand-500 ring-2 ring-brand-500/70 shadow-[0_0_18px_-4px_rgba(59,130,246,0.6)]'
                    : 'bg-card text-text-secondary hover:text-text-primary hover:bg-card/70 border border-border/70'
                }`}
                title={item.label}
                aria-label={item.label}
                aria-current={active ? 'page' : undefined}
              >
                <item.icon className="w-5 h-5" />
              </button>
            );
          })}
        </div>

        <div className="mt-auto flex flex-col items-center gap-2.5 pt-3 border-t border-border/60 w-full">
          <button
            onClick={toggleTheme}
            className="rail-pill bg-card border border-border/70 text-text-secondary hover:text-text-primary"
            title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
            aria-label="Toggle theme"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>

          {profile && (
            <button
              onClick={() => onTabChange('profile')}
              className={`w-11 h-11 rounded-full overflow-hidden shrink-0 transition-all ${
                activeTab === 'profile' ? 'ring-2 ring-brand-500/80' : 'ring-2 ring-transparent hover:ring-brand-500/40'
              }`}
              title="View Profile"
              aria-label="View profile"
            >
              {profile.avatar_url ? (
                <img src={profile.avatar_url} alt="" className="w-full h-full object-cover" />
              ) : (
                <span className="w-full h-full flex items-center justify-center bg-brand-600 text-white font-bold">
                  {profile.username?.charAt(0).toUpperCase() || 'U'}
                </span>
              )}
            </button>
          )}

          <button
            onClick={signOut}
            className="rail-pill bg-card border border-border/70 text-text-muted hover:text-red-400"
            title="Logout"
            aria-label="Logout"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </aside>

      {/* All screens: top bar with title, notifications, theme, avatar */}
      <nav className="fixed top-0 left-0 right-0 md:left-[76px] bg-background/85 backdrop-blur-2xl px-4 py-2.5 z-40 md:rounded-bl-[28px] border-b border-border/50 md:border-b-0">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-2">
          {/* Mobile: brand */}
          <div className="flex md:hidden items-center gap-2 min-w-0">
            <div className="w-8 h-8 bg-brand-600 rounded-full flex items-center justify-center font-black text-white italic text-sm shadow-lg shadow-brand-600/30 shrink-0">
              D
            </div>
            <span className="text-lg font-bold tracking-tight text-text-primary truncate">
              {navItems.find(i => i.id === activeTab)?.label || (activeTab === 'profile' ? 'Profile' : 'DevCollab')}
            </span>
          </div>

          {/* Desktop: active section label */}
          <div className="hidden md:flex items-center gap-3">
            <span className="text-xl font-bold tracking-tight text-text-primary">
              {navItems.find(i => i.id === activeTab)?.label || (activeTab === 'profile' ? 'Profile' : 'DevCollab')}
            </span>
          </div>

          <div className="flex items-center gap-2 ml-auto">
            <button
              onClick={() => onTabChange('search')}
              className="hidden sm:flex items-center gap-2 bg-card border border-border/70 rounded-full pl-3 pr-4 py-1.5 text-text-muted hover:border-brand-500/40 transition-colors"
              title="Search developers"
              aria-label="Search developers"
            >
              <Search className="w-4 h-4" />
              <span className="text-sm">Search</span>
            </button>

            <div className="relative">
              <button
                onClick={() => {
                  setIsNotifOpen(!isNotifOpen);
                  markAllRead();
                }}
                className="w-10 h-10 rounded-full bg-card border border-border/70 flex items-center justify-center text-text-secondary hover:text-brand-500 hover:border-brand-500/40 transition-colors relative"
                title="Notifications"
                aria-label="Notifications"
              >
                <Bell className="w-4 h-4" />
                {unreadCount > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 bg-red-500 text-white text-[10px] font-bold rounded-full flex items-center justify-center border-2 border-background">
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                )}
              </button>

              <AnimatePresence>
                {isNotifOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: 10, scale: 0.95 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 10, scale: 0.95 }}
                    className="fixed inset-x-4 top-16 md:absolute md:left-auto md:right-0 md:top-auto md:mt-2 md:w-96 bg-card border border-border rounded-3xl shadow-2xl z-50 overflow-hidden"
                  >
                    <div className="p-4 border-b border-border flex items-center justify-between">
                      <span className="text-base font-bold text-text-primary">Notifications</span>
                      <button
                        onClick={() => {
                          markAllRead();
                          setIsNotifOpen(false);
                        }}
                        className="text-xs font-medium text-text-muted hover:text-text-primary transition-colors"
                      >
                        Mark all as read
                      </button>
                    </div>

                    <div className="px-4 border-b border-border flex items-center gap-3 text-sm font-medium text-text-muted">
                      <span className="py-2 border-b-2 border-brand-500 text-text-primary flex items-center gap-1.5">
                        Notifications
                        {unreadCount > 0 && (
                          <span className="bg-brand-600 text-white text-[10px] px-1.5 py-0.5 rounded-full">{unreadCount}</span>
                        )}
                      </span>
                    </div>

                    <div className="max-h-80 overflow-y-auto custom-scrollbar">
                      {items.length === 0 ? (
                        <div className="p-4 text-center text-sm text-text-muted">No notifications yet.</div>
                      ) : (
                        items.map(item => {
                          const lastRead = localStorage.getItem('lastReadNotifications') || new Date(0).toISOString();
                          const isUnread = item.created_at > lastRead;

                          if (item.kind === 'invite') {
                            const inv = item.invite;
                            const project = inv.project;
                            const inviter = project?.profile?.username || 'The owner';
                            const busy = busyInvite === inv.project_id;
                            return (
                              <div
                                key={item.id}
                                className="p-4 border-b border-border/50 flex items-start gap-3"
                              >
                                <div className="w-10 h-10 rounded-full bg-brand-500/15 border border-brand-500/30 flex items-center justify-center text-brand-500 shrink-0">
                                  <UserPlus size={18} />
                                </div>
                                <div className="flex flex-col flex-1 gap-0.5 min-w-0">
                                  <span className="text-sm font-medium text-text-primary">
                                    <span className="font-bold">{inviter}</span> invited you to join <span className="font-bold">{project?.title || 'a project'}</span>
                                  </span>
                                  <span className="text-xs text-text-secondary line-clamp-2">
                                    {project?.description || 'Project invite'}
                                  </span>
                                  <span className="text-xs text-text-muted mt-0.5">
                                    {new Date(item.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} • Project Invite
                                  </span>
                                  <div className="flex items-center gap-2 mt-2">
                                    <button
                                      onClick={() => handleInvite(inv, true)}
                                      disabled={busy}
                                      className="flex items-center gap-1 text-xs font-bold text-white bg-brand-600 hover:bg-brand-700 px-3 py-1.5 rounded-full transition-colors disabled:opacity-60"
                                    >
                                      {busy ? <Loader2 size={12} className="animate-spin" /> : <Check size={12} />}
                                      Accept
                                    </button>
                                    <button
                                      onClick={() => handleInvite(inv, false)}
                                      disabled={busy}
                                      className="flex items-center gap-1 text-xs font-bold text-text-secondary bg-surface hover:bg-card px-3 py-1.5 rounded-full border border-border transition-colors disabled:opacity-60"
                                    >
                                      <X size={12} />
                                      Decline
                                    </button>
                                  </div>
                                </div>
                                {isUnread && (
                                  <div className="w-2 h-2 bg-brand-500 rounded-full mt-2 shrink-0"></div>
                                )}
                              </div>
                            );
                          }

                          if (item.kind === 'decline') {
                            const dec = item.decline;
                            const who = dec.profile?.username || 'A developer';
                            const title = dec.project?.title || 'your project';
                            return (
                              <div
                                key={item.id}
                                className="p-4 border-b border-border/50 flex items-start gap-3"
                              >
                                <div className="w-10 h-10 rounded-full bg-red-500/10 border border-red-500/20 flex items-center justify-center text-red-400 shrink-0 overflow-hidden">
                                  {dec.profile?.avatar_url ? (
                                    <img src={dec.profile.avatar_url} alt="" className="w-full h-full object-cover" />
                                  ) : (
                                    <X size={18} />
                                  )}
                                </div>
                                <div className="flex flex-col flex-1 gap-0.5 min-w-0">
                                  <span className="text-sm font-medium text-text-primary">
                                    <span className="font-bold">{who}</span> declined the invite to <span className="font-bold">{title}</span>
                                  </span>
                                  <span className="text-xs text-text-muted mt-0.5">
                                    {new Date(item.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} • Invite Declined
                                  </span>
                                </div>
                                {isUnread && (
                                  <div className="w-2 h-2 bg-brand-500 rounded-full mt-2 shrink-0"></div>
                                )}
                              </div>
                            );
                          }

                          const req = item.message;
                          const text = req.content || '';
                          const header = text.split('\n')[0];
                          const isProjectUpdate = !req.is_help_request;

                          return (
                            <div
                              key={item.id}
                              onClick={() => {
                                setTargetMessageId(req.id);
                                onTabChange('world');
                                setIsNotifOpen(false);
                              }}
                              className="p-4 border-b border-border/50 hover:bg-surface/50 cursor-pointer transition-colors flex items-start gap-3"
                            >
                              <div className="w-10 h-10 rounded-full bg-surface border border-border overflow-hidden shrink-0">
                                <img src={req.profile?.avatar_url || `https://api.dicebear.com/7.x/avataaars/svg?seed=${req.profile?.username}`} alt="" className="w-full h-full object-cover" />
                              </div>
                              <div className="flex flex-col flex-1 gap-0.5 min-w-0">
                                <span className="text-sm font-medium text-text-primary">
                                  <span className="font-bold">{req.profile?.username || 'User'}</span> {isProjectUpdate ? 'posted an update' : 'asked for help'}
                                </span>
                                <span className="text-xs text-text-secondary line-clamp-1">
                                  {header}
                                </span>
                                <span className="text-xs text-text-muted mt-0.5">
                                  {new Date(req.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} • {isProjectUpdate ? 'Project Update' : 'Help Request'}
                                </span>
                              </div>
                              {isUnread && (
                                <div className="w-2 h-2 bg-brand-500 rounded-full mt-2 shrink-0"></div>
                              )}
                            </div>
                          );
                        })
                      )}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            <button
              onClick={toggleTheme}
              className="md:hidden w-10 h-10 rounded-full bg-card border border-border/70 flex items-center justify-center text-text-secondary hover:text-brand-500 hover:border-brand-500/40 transition-colors"
              title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
              aria-label="Toggle theme"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </nav>

      {/* Mobile: bottom tab bar */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-50 bg-surface/90 backdrop-blur-2xl border-t border-border/60 rounded-t-[28px] px-3 pt-2.5 pb-[calc(0.625rem+env(safe-area-inset-bottom))]">
        <div className="flex items-center justify-around gap-1">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => onTabChange(item.id)}
                aria-label={item.label}
                aria-current={active ? 'page' : undefined}
                className={`flex flex-col items-center justify-center gap-1 py-1.5 px-4 rounded-2xl transition-all min-w-[72px] ${
                  active ? 'text-brand-500' : 'text-text-muted hover:text-text-primary'
                }`}
              >
                <span
                  className={`w-11 h-7 rounded-full flex items-center justify-center transition-all ${
                    active ? 'bg-brand-600 text-white shadow-lg shadow-brand-600/30' : 'bg-transparent'
                  }`}
                >
                  <item.icon className="w-[18px] h-[18px]" />
                </span>
                <span className={`text-[10px] font-semibold ${active ? 'text-brand-500' : ''}`}>{item.label}</span>
              </button>
            );
          })}

          {profile && (
            <button
              onClick={() => onTabChange('profile')}
              aria-label="Profile"
              aria-current={activeTab === 'profile' ? 'page' : undefined}
              className={`flex flex-col items-center justify-center gap-1 py-1.5 px-4 rounded-2xl transition-all min-w-[72px] ${
                activeTab === 'profile' ? 'text-brand-500' : 'text-text-muted hover:text-text-primary'
              }`}
            >
              <span
                className={`w-11 h-7 rounded-full flex items-center justify-center transition-all ${
                  activeTab === 'profile' ? 'ring-2 ring-brand-500 overflow-hidden' : ''
                }`}
              >
                {profile.avatar_url ? (
                  <img src={profile.avatar_url} alt="" className="w-7 h-7 rounded-full object-cover" />
                ) : (
                  <span className={`w-7 h-7 rounded-full flex items-center justify-center text-[11px] font-bold ${activeTab === 'profile' ? 'bg-brand-600 text-white' : 'bg-card border border-border text-text-secondary'}`}>
                    {profile.username?.charAt(0).toUpperCase() || 'U'}
                  </span>
                )}
              </span>
              <span className={`text-[10px] font-semibold ${activeTab === 'profile' ? 'text-brand-500' : ''}`}>Profile</span>
            </button>
          )}
        </div>
      </nav>
    </>
  );
};
