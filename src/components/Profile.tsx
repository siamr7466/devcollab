import React, { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { useNotifications } from '../contexts/NotificationContext';
import { InviteCard } from './InviteCard';
import { UserAvatar } from './UserAvatar';
import { GitHubProfilePanel } from './GitHubProfilePanel';
import {
  Loader2, Globe, Github, Twitter, Linkedin, Plus, X, Check, Edit2, Calendar, Award,
  LogOut, UserPlus, ExternalLink, RefreshCw, Unlink, Link2,
} from 'lucide-react';
import { motion } from 'framer-motion';

export const Profile: React.FC = () => {
  const {
    profile: authProfile, signOut, connectGitHub, unlinkGitHub,
    isGitHubConnected, githubToken, githubTokenExpired, githubConnectError, clearGitHubConnectError,
    refreshProfile, syncGitHubProfile,
  } = useAuth();
  const { toast } = useToast();
  const { pendingInvites, respondToInvite } = useNotifications();

  const [signingOut, setSigningOut] = useState(false);
  const [busyInvite, setBusyInvite] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [unlinking, setUnlinking] = useState(false);
  const [confirmUnlink, setConfirmUnlink] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [localConnectError, setLocalConnectError] = useState<string | null>(null);

  // Form state
  const [fullName, setFullName] = useState('');
  const [bio, setBio] = useState('');
  const [expertise, setExpertise] = useState<string[]>([]);
  const [newExpertise, setNewExpertise] = useState('');
  const [socialLinks, setSocialLinks] = useState<Record<string, string>>({});
  const [newSocialKey, setNewSocialKey] = useState('');
  const [newSocialValue, setNewSocialValue] = useState('');

  useEffect(() => {
    if (authProfile) {
      setFullName(authProfile.full_name || '');
      setBio(authProfile.bio || '');
      setExpertise(authProfile.expertise || []);
      setSocialLinks(authProfile.social_links || {});
    }
  }, [authProfile]);

  // A connect error belongs to the click that caused it. Hide it after a short
  // time so the GitHub section returns to the normal message and button.
  useEffect(() => {
    if (!localConnectError && !githubConnectError) return;
    const timer = window.setTimeout(() => {
      setLocalConnectError(null);
      clearGitHubConnectError();
    }, 8000);
    return () => window.clearTimeout(timer);
  }, [localConnectError, githubConnectError, clearGitHubConnectError]);

  const handleSignOut = async () => {
    setSigningOut(true);
    try {
      await signOut();
    } catch (err) {
      console.error('Sign out failed:', err);
      toast.error('Could not sign out. Please try again.');
      setSigningOut(false);
    }
  };

  const handleSave = async () => {
    if (!authProfile) return;
    setSaving(true);
    const { error } = await supabase
      .from('profiles')
      .update({
        full_name: fullName,
        bio: bio.trim() || null,
        expertise,
        social_links: socialLinks,
      })
      .eq('id', authProfile.id);

    if (!error) {
      setEditing(false);
      refreshProfile();
    } else {
      toast.error('Failed to update profile. Please try again.');
      console.error('Profile update failed:', error);
    }
    setSaving(false);
  };

  const handleConnect = async () => {
    setConnecting(true);
    setLocalConnectError(null);
    clearGitHubConnectError();
    const err = await connectGitHub();
    if (err) {
      setLocalConnectError(err);
      setConnecting(false);
    }
  };

  const handleSync = async () => {
    setSyncing(true);
    const ok = await syncGitHubProfile(true);
    if (ok) {
      await refreshProfile();
      toast.success('GitHub profile synced.');
    } else {
      toast.error('Could not sync GitHub profile.');
    }
    setSyncing(false);
  };

  const handleUnlink = async () => {
    setUnlinking(true);
    const err = await unlinkGitHub();
    if (err) {
      toast.error(err);
      setUnlinking(false);
    } else {
      toast.success('GitHub unlinked.');
      setConfirmUnlink(false);
      setUnlinking(false);
    }
  };

  const addExpertise = () => {
    if (!newExpertise.trim()) return;
    if (!expertise.includes(newExpertise.trim())) {
      setExpertise([...expertise, newExpertise.trim()]);
    }
    setNewExpertise('');
  };

  const removeExpertise = (tag: string) => {
    setExpertise(expertise.filter(t => t !== tag));
  };

  const addSocialLink = () => {
    if (!newSocialKey.trim() || !newSocialValue.trim()) return;
    setSocialLinks({ ...socialLinks, [newSocialKey.trim()]: newSocialValue.trim() });
    setNewSocialKey('');
    setNewSocialValue('');
  };

  const removeSocialLink = (key: string) => {
    const next = { ...socialLinks };
    delete next[key];
    setSocialLinks(next);
  };

  if (!authProfile) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-slate-300">
        <Loader2 className="animate-spin mb-2" size={32} />
        <p>Loading profile...</p>
      </div>
    );
  }

  const hasGitHub = !!authProfile.github_username;
  const shownConnectError = localConnectError || githubConnectError;

  return (
    <div className="max-w-4xl mx-auto p-3 md:p-8">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="space-y-4 md:space-y-6"
      >
        {/* One profile card: header, expertise, social links and GitHub */}
        <div className="bg-card/70 border border-border/70 rounded-3xl overflow-hidden">
          {/* Header */}
          <div className="h-24 md:h-28 bg-gradient-to-r from-brand-600 via-brand-500 to-brand-700" />
          <div className="px-4 md:px-8 pb-5 md:pb-6">
            <div className="flex flex-col sm:flex-row sm:items-end gap-3 -mt-10 md:-mt-12">
              <UserAvatar
                src={authProfile.avatar_url}
                name={authProfile.full_name || authProfile.username}
                className="w-20 h-20 md:w-24 md:h-24 rounded-2xl border-4 border-card shrink-0 text-3xl"
              />
              <div className="flex-1 min-w-0 sm:pb-1">
                {editing ? (
                  <input
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full max-w-xs text-lg md:text-2xl font-bold bg-surface border border-border text-text-primary rounded-lg px-2.5 md:px-3 py-1 focus:ring-2 focus:ring-brand-500/50 focus:outline-none"
                    placeholder="Your Name"
                  />
                ) : (
                  <h1 className="text-xl md:text-2xl font-bold text-text-primary truncate">
                    {authProfile.full_name || 'Anonymous Developer'}
                  </h1>
                )}
                <p className="text-text-muted text-xs md:text-sm font-medium truncate">@{authProfile.username}</p>
              </div>

              <div className="flex gap-2 shrink-0">
                {editing ? (
                  <>
                    <button
                      onClick={() => { setEditing(false); refreshProfile(); }}
                      className="px-4 py-2 text-text-secondary hover:text-text-primary transition-colors text-sm font-medium"
                    >
                      Cancel
                    </button>
                    <button
                      onClick={handleSave}
                      disabled={saving}
                      className="px-4 py-2 bg-brand-600 text-white rounded-full hover:bg-brand-700 transition-colors flex items-center gap-2 text-sm font-semibold disabled:opacity-60"
                    >
                      {saving ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} />} Save
                    </button>
                  </>
                ) : (
                  <button
                    onClick={() => setEditing(true)}
                    className="px-4 py-2 bg-surface border border-border text-text-primary rounded-full hover:border-brand-500/50 transition-colors flex items-center gap-2 text-sm font-semibold"
                  >
                    <Edit2 size={14} /> Edit Profile
                  </button>
                )}
              </div>
            </div>

            {editing ? (
              <textarea
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                placeholder="Short bio: your focus, skills and goals"
                rows={3}
                className="w-full mt-4 p-3 bg-surface border border-border text-text-primary rounded-xl text-sm placeholder:text-text-muted focus:ring-2 focus:ring-brand-500/50 focus:outline-none"
              />
            ) : (
              <p className={`text-sm leading-relaxed mt-4 ${authProfile.bio ? 'text-text-secondary' : 'text-text-muted'}`}>
                {authProfile.bio || 'No bio yet. Use Edit Profile to add one.'}
              </p>
            )}

            <div className="flex flex-wrap items-center gap-2 mt-4 text-xs">
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-surface border border-border/70 text-text-secondary">
                <Calendar size={12} className="text-text-muted" /> Joined {new Date(authProfile.created_at).toLocaleDateString()}
              </span>
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-surface border border-border/70 text-text-secondary font-mono">
                <Award size={12} className="text-text-muted" /> ID: {authProfile.unique_id}
              </span>
              {hasGitHub && (
                <a
                  href={`https://github.com/${authProfile.github_username}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-brand-500/10 border border-brand-500/20 text-brand-500 font-semibold hover:bg-brand-500/20 transition-colors"
                >
                  <Github size={12} /> @{authProfile.github_username} <ExternalLink size={10} />
                </a>
              )}
            </div>
          </div>

          {/* Expertise + Social links */}
          <div className="border-t border-border/70 px-4 md:px-8 py-5 md:py-6 grid grid-cols-1 md:grid-cols-2 gap-5 md:gap-8">
            <div>
              <div className="flex items-center justify-between gap-2 mb-3">
                <h3 className="text-xs font-bold text-text-muted uppercase tracking-wider">Expertise</h3>
                {editing && (
                  <div className="flex gap-2 flex-1 min-w-0 justify-end">
                    <input
                      type="text"
                      value={newExpertise}
                      onChange={(e) => setNewExpertise(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && addExpertise()}
                      className="flex-1 md:flex-none min-w-0 md:w-28 bg-surface border border-border text-text-primary rounded-lg px-2 py-1.5 text-sm focus:ring-1 focus:ring-brand-500 focus:outline-none"
                      placeholder="Add skill"
                    />
                    <button onClick={addExpertise} aria-label="Add skill" className="p-2 shrink-0 bg-brand-600 text-white rounded-md hover:bg-brand-700">
                      <Plus size={16} />
                    </button>
                  </div>
                )}
              </div>
              {expertise.length === 0 ? (
                <p className="text-sm text-text-muted">No expertise added yet.</p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {expertise.map(tag => (
                    <span key={tag} className="inline-flex items-center gap-1 bg-brand-500/10 text-brand-500 text-xs font-semibold px-2.5 py-1 rounded-full border border-brand-500/20">
                      {tag}
                      {editing && (
                        <button onClick={() => removeExpertise(tag)} className="ml-1 text-brand-500 hover:text-brand-700" aria-label={`Remove ${tag}`}>
                          <X size={12} />
                        </button>
                      )}
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div>
              <div className="flex items-center justify-between gap-2 mb-3">
                <h3 className="text-xs font-bold text-text-muted uppercase tracking-wider">Social Links</h3>
                {editing && (
                  <div className="flex flex-wrap gap-2 text-sm flex-1 min-w-0 justify-end">
                    <input
                      type="text"
                      value={newSocialKey}
                      onChange={(e) => setNewSocialKey(e.target.value)}
                      className="flex-1 md:flex-none min-w-0 md:w-20 bg-surface border border-border text-text-primary rounded-lg px-2 py-1.5 focus:ring-1 focus:ring-brand-500 focus:outline-none"
                      placeholder="Site"
                    />
                    <input
                      type="text"
                      value={newSocialValue}
                      onChange={(e) => setNewSocialValue(e.target.value)}
                      className="flex-1 md:flex-none min-w-0 md:w-28 bg-surface border border-border text-text-primary rounded-lg px-2 py-1.5 focus:ring-1 focus:ring-brand-500 focus:outline-none"
                      placeholder="URL"
                    />
                    <button onClick={addSocialLink} aria-label="Add social link" className="p-2 shrink-0 bg-brand-600 text-white rounded-md hover:bg-brand-700">
                      <Plus size={16} />
                    </button>
                  </div>
                )}
              </div>
              {Object.entries(socialLinks).length === 0 ? (
                <p className="text-sm text-text-muted">No social links added yet.</p>
              ) : (
                <div className="space-y-2">
                  {Object.entries(socialLinks).map(([key, value]) => {
                    const Icon = key.toLowerCase().includes('github') ? Github :
                      key.toLowerCase().includes('twitter') ? Twitter :
                      key.toLowerCase().includes('linkedin') ? Linkedin : Globe;
                    return (
                      <div key={key} className="flex items-center justify-between bg-surface p-2.5 rounded-xl border border-border/50">
                        <a href={value} target="_blank" rel="noopener noreferrer" className="flex items-center gap-3 min-w-0">
                          <Icon size={16} className="text-text-muted shrink-0" />
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-text-primary capitalize truncate">{key}</p>
                            <p className="text-xs text-brand-500 truncate">{value}</p>
                          </div>
                        </a>
                        {editing && (
                          <button onClick={() => removeSocialLink(key)} className="text-text-muted hover:text-red-500 shrink-0" aria-label={`Remove ${key}`}>
                            <X size={16} />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* GitHub */}
          <div className="border-t border-border/70 px-4 md:px-8 py-5 md:py-6">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <h3 className="text-xs font-bold text-text-muted uppercase tracking-wider">GitHub</h3>
              <div className="flex flex-wrap items-center gap-2">
                {isGitHubConnected && (
                  <span className="text-xs text-emerald-500 font-semibold flex items-center gap-1">
                    <Check size={12} /> Connected
                  </span>
                )}
                {isGitHubConnected && githubToken && (
                  <button
                    onClick={handleSync}
                    disabled={syncing}
                    className="flex items-center gap-1.5 text-xs font-bold text-white bg-brand-600 hover:bg-brand-700 px-3 py-1.5 rounded-full transition-colors disabled:opacity-60"
                  >
                    {syncing ? <Loader2 size={12} className="animate-spin" /> : <RefreshCw size={12} />}
                    Sync profile
                  </button>
                )}
                {hasGitHub && !isGitHubConnected && !confirmUnlink && (
                  <button
                    onClick={handleConnect}
                    disabled={connecting}
                    className="flex items-center gap-1.5 text-xs font-bold text-white bg-brand-600 hover:bg-brand-700 px-3 py-1.5 rounded-full transition-colors disabled:opacity-60"
                  >
                    {connecting ? <Loader2 size={12} className="animate-spin" /> : <Github size={12} />}
                    {githubTokenExpired ? 'Sign in again' : 'Reconnect GitHub'}
                  </button>
                )}
                {hasGitHub && !confirmUnlink && (
                  <button
                    onClick={() => setConfirmUnlink(true)}
                    className="flex items-center gap-1.5 text-xs font-bold text-red-400 hover:text-red-300 bg-red-500/10 border border-red-500/25 px-3 py-1.5 rounded-full transition-colors"
                  >
                    <Unlink size={12} /> Unlink GitHub
                  </button>
                )}
                {confirmUnlink && (
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={handleUnlink}
                      disabled={unlinking}
                      className="flex items-center gap-1.5 text-xs font-bold text-white bg-red-500 hover:bg-red-600 px-3 py-1.5 rounded-full transition-colors disabled:opacity-60"
                    >
                      {unlinking ? <Loader2 size={12} className="animate-spin" /> : <Unlink size={12} />}
                      Confirm unlink
                    </button>
                    <button
                      onClick={() => setConfirmUnlink(false)}
                      disabled={unlinking}
                      className="text-xs font-bold text-text-secondary hover:text-text-primary bg-surface border border-border px-3 py-1.5 rounded-full transition-colors"
                    >
                      Cancel
                    </button>
                  </div>
                )}
              </div>
            </div>

            {shownConnectError && (
              <div className="bg-red-500/10 border border-red-500/20 text-red-400 p-3 rounded-xl text-sm mb-4">
                {shownConnectError}
              </div>
            )}

            {hasGitHub ? (
              <GitHubProfilePanel username={authProfile.github_username!} />
            ) : (
              <div className="flex flex-col items-center text-center gap-3 py-8">
                <div className="w-12 h-12 rounded-2xl bg-brand-500/10 border border-brand-500/20 flex items-center justify-center text-brand-500">
                  <Link2 size={22} />
                </div>
                <p className="text-sm text-text-secondary max-w-sm">
                  Link up with GitHub to sync your profile, public repos and contributions.
                </p>
                <button
                  onClick={handleConnect}
                  disabled={connecting}
                  className="flex items-center gap-2 text-xs font-bold text-white bg-[#24292e] hover:bg-[#1b1f23] px-4 py-2 rounded-full transition-colors disabled:opacity-60"
                >
                  {connecting ? <Loader2 size={14} className="animate-spin" /> : <Github size={14} />}
                  Connect GitHub
                </button>
              </div>
            )}
          </div>
        </div>
      </motion.div>

      {/* Invitations (shown here on mobile since the Projects sidebar is hidden) */}
      {pendingInvites.length > 0 && (
        <div className="mt-6 bg-card/70 border border-border/70 rounded-3xl p-4 md:p-6">
          <h3 className="text-sm font-bold text-text-muted uppercase tracking-wider mb-3 flex items-center gap-2">
            <UserPlus size={14} /> Invitations
            <span className="bg-brand-600 text-white text-[10px] font-bold px-1.5 py-0.5 rounded-full">{pendingInvites.length}</span>
          </h3>
          <div className="space-y-3">
            {pendingInvites.map(inv => (
              <InviteCard
                key={inv.project_id}
                invite={inv}
                busy={busyInvite === inv.project_id}
                onAccept={async () => {
                  setBusyInvite(inv.project_id);
                  try {
                    await respondToInvite(inv, true);
                    toast.success(`You joined ${inv.project!.title}.`);
                  } catch (err) {
                    console.error('Invite response failed:', err);
                    toast.error('Could not answer the invite. Please try again.');
                  } finally {
                    setBusyInvite(null);
                  }
                }}
                onDecline={async () => {
                  setBusyInvite(inv.project_id);
                  try {
                    await respondToInvite(inv, false);
                    toast.info(`You declined the invite to ${inv.project!.title}.`);
                  } catch (err) {
                    console.error('Invite response failed:', err);
                    toast.error('Could not answer the invite. Please try again.');
                  } finally {
                    setBusyInvite(null);
                  }
                }}
              />
            ))}
          </div>
        </div>
      )}

      {/* Mobile only: sign out (desktop has logout in the left rail) */}
      <div className="md:hidden mt-6">
        <button
          onClick={handleSignOut}
          disabled={signingOut}
          className="w-full flex items-center justify-center gap-2 py-3.5 rounded-full bg-card border border-red-500/30 text-red-400 hover:bg-red-500/10 hover:border-red-500/50 transition-colors text-sm font-semibold disabled:opacity-60"
        >
          {signingOut ? <Loader2 size={16} className="animate-spin" /> : <LogOut size={16} />}
          {signingOut ? 'Signing out...' : 'Sign out'}
        </button>
      </div>
    </div>
  );
};
