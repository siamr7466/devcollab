import React, { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { useNotifications } from '../contexts/NotificationContext';
import { Project, ProjectInvite } from '../types';
import { InviteCard } from './InviteCard';
import { MessageSquare, Plus, Search, Tag, Loader2, User as UserIcon, Edit2, Trash2, X, Check, UserPlus, LogOut, Github } from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';
import { motion, AnimatePresence } from 'framer-motion';

interface ProjectsProps {
  onProjectSelect?: (project: Project) => void;
  onViewProfile?: (profile: import('../types').Profile) => void;
}

export const Projects: React.FC<ProjectsProps> = ({ onProjectSelect, onViewProfile }) => {
  const { profile } = useAuth();
  const { toast } = useToast();
  const { refreshInvites, respondToInvite } = useNotifications();
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  // Invitations sent to me. These show in the Invitations panel, not as project cards.
  const [invites, setInvites] = useState<ProjectInvite[]>([]);
  const [busyInvite, setBusyInvite] = useState<string | null>(null);
  const [confirmLeaveId, setConfirmLeaveId] = useState<string | null>(null);
  const [leavingId, setLeavingId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [isCreating, setIsCreating] = useState(false);
  
  // Create state
  const [newProject, setNewProject] = useState({ title: '', description: '', tags: '', github_repo_url: '' });
  
  // Edit state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editProject, setEditProject] = useState({ title: '', description: '', tags: '' });
  const [invitingId, setInvitingId] = useState<string | null>(null);
  const [inviteUsername, setInviteUsername] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  useEffect(() => {
    fetchProjects();
    // Refresh when an invite is accepted or a project is left from another screen.
    const onChange = () => fetchProjects();
    window.addEventListener('devcollab:projects-changed', onChange);
    return () => window.removeEventListener('devcollab:projects-changed', onChange);
  }, []);

  async function fetchProjects() {
    setLoading(true);
    const { data, error } = await supabase
      .from('projects')
      .select('*, profile:profiles!projects_leader_id_fkey(*)')
      .eq('status', 'published')
      .order('created_at', { ascending: false })
      .limit(30);

    if (error) {
      console.error("Error fetching projects:", error);
    }
    
    if (!error && data) {
      setProjects(data);
    }

    // Invitations sent to me (pending), with the project details I may read.
    if (profile) {
      const { data: myInvites, error: invitesError } = await supabase
        .from('project_members')
        .select('project_id, user_id, joined_at, status, project:projects(*, profile:profiles!projects_leader_id_fkey(*))')
        .eq('user_id', profile.id)
        .eq('status', 'pending');

      if (invitesError) console.error('Error fetching invitations:', invitesError);
      setInvites(((myInvites || []) as unknown as ProjectInvite[]).filter(i => i.project));
    } else {
      setInvites([]);
    }
    setLoading(false);
  }

  async function handleLeaveProject(projectId: string) {
    if (!profile) return;
    setLeavingId(projectId);
    const { error } = await supabase
      .from('project_members')
      .delete()
      .eq('project_id', projectId)
      .eq('user_id', profile.id);

    setLeavingId(null);
    setConfirmLeaveId(null);

    if (error) {
      toast.error('Failed to leave the project. Please try again.');
      console.error('Leave project failed:', error);
      return;
    }
    toast.success('You left the project.');
    refreshInvites();
    fetchProjects();
  }

  async function handleCreateProject() {
    if (!profile || !newProject.title) return;

    let repoUrl = newProject.github_repo_url.trim() || null;

    // Auto-create GitHub repo if user is connected and no URL provided
    if (!repoUrl) {
      const { data: { session } } = await supabase.auth.getSession();
      const token = session?.provider_token ?? (session?.user ? localStorage.getItem(`github_token_${session.user.id}`) : null);
      if (token && session?.user) {
        try {
          const { createGitHubRepo } = await import('../lib/github');
          const url = await createGitHubRepo(token, newProject.title, newProject.description || '', session.user.id);
          if (url) {
            repoUrl = url;
            toast.success(`GitHub repo created and linked.`);
          }
        } catch (err) {
          console.error('GitHub repo creation error:', err);
        }
      }
    }

    const { error } = await supabase.from('projects').insert([
      {
        title: newProject.title,
        description: newProject.description,
        tags: newProject.tags.split(',').map(t => t.trim()).filter(t => t),
        user_id: profile.id,
        github_repo_url: repoUrl,
      }
    ]);

    if (!error) {
      setIsCreating(false);
      setNewProject({ title: '', description: '', tags: '', github_repo_url: '' });
      fetchProjects();
    } else {
      toast.error("Failed to create project. Please try again.");
      console.error('Project create failed:', error);
    }
  }
  
  async function handleUpdateProject(id: string) {
    if (!profile || !editProject.title) return;

    const { error } = await supabase
      .from('projects')
      .update({
        title: editProject.title,
        description: editProject.description,
        tags: editProject.tags.split(',').map(t => t.trim()).filter(t => t),
      })
      .eq('id', id)
      .eq('user_id', profile.id);

    if (!error) {
      setEditingId(null);
      fetchProjects();
      toast.success('Project updated.');
    } else {
      toast.error('Failed to update project. Please try again.');
      console.error('Project update failed:', error);
    }
  }
  
  async function handleDeleteProject(id: string) {
    if (!profile) return;
    setConfirmDeleteId(null);

    const { error } = await supabase
      .from('projects')
      .delete()
      .eq('id', id)
      .eq('user_id', profile.id);

    if (!error) {
      fetchProjects();
      toast.success('Project deleted.');
    } else {
      toast.error('Failed to delete project. Please try again.');
      console.error('Project delete failed:', error);
    }
  }

  const startEditing = (p: Project) => {
    setEditingId(p.id);
    setEditProject({
      title: p.title,
      description: p.description,
      tags: p.tags.join(', ')
    });
  };

  const handleAddMember = async (projectId: string) => {
    // Accept both "user_name" and "@user_name".
    const username = inviteUsername.trim().replace(/^@+/, '');
    if (!username) return;

    const { data: user, error: userError } = await supabase
      .from('profiles')
      .select('id')
      .eq('username', username)
      .single();

    if (userError || !user) {
      toast.error('Developer not found. Check the exact username.');
      return;
    }

    // Cannot invite yourself. The project owner is already the leader.
    if (user.id === profile?.id) {
      toast.error('You cannot invite yourself. You are already the project leader.');
      return;
    }

    // Block duplicate members before insert to give a clear message
    const { data: existing, error: existingError } = await supabase
      .from('project_members')
      .select('user_id')
      .eq('project_id', projectId)
      .eq('user_id', user.id)
      .maybeSingle();

    if (existingError) {
      toast.error('Failed to check members. Please try again.');
      console.error('Member check failed:', existingError);
      return;
    }

    if (existing) {
      toast.info('This developer is already a member of the project.');
      return;
    }

    const { error } = await supabase
      .from('project_members')
      .insert({ project_id: projectId, user_id: user.id, status: 'pending' });

    if (error) {
      // 23505 = duplicate key race, keep it friendly
      if (error.code === '23505') {
        toast.info('This developer is already a member of the project.');
      } else {
        toast.error('Failed to add member. Please try again.');
        console.error('Member add failed:', error);
      }
    } else {
      toast.success(`Invite sent to @${username}.`);
      setInvitingId(null);
      setInviteUsername('');
      fetchProjects();
    }
  };

  const handleRespondInvite = async (invite: ProjectInvite, accept: boolean) => {
    if (busyInvite) return;
    setBusyInvite(invite.project_id);
    try {
      await respondToInvite(invite, accept);
      const title = invite.project?.title || 'the project';
      if (accept) {
        toast.success(`You joined ${title}.`);
      } else {
        toast.info(`You declined the invite to ${title}.`);
      }
      setInvites(prev => prev.filter(i => i.project_id !== invite.project_id));
      await fetchProjects();
    } catch (err) {
      console.error('Invite response failed:', err);
      toast.error('Could not answer the invite. Please try again.');
    } finally {
      setBusyInvite(null);
    }
  };

  // A pending invitation is not a project I belong to yet. Keep it out of the list.
  const invitedProjectIds = new Set(invites.map(i => i.project_id));
  const filteredProjects = projects.filter(p =>
    !invitedProjectIds.has(p.id) && (
      p.title.toLowerCase().includes(search.toLowerCase()) ||
      p.tags.some(t => t.toLowerCase().includes(search.toLowerCase()))
    )
  );

  return (
    <div className="flex-1 overflow-y-auto bg-background">
      <div className="max-w-6xl mx-auto p-4 md:p-6">
        <div className="flex items-center justify-between gap-4 mb-6">
          <div>
            <h1 className="text-2xl font-bold text-text-primary tracking-tight">Projects</h1>
            <p className="text-sm text-text-muted mt-0.5">Your projects and the projects you joined</p>
          </div>
          <button 
            onClick={() => setIsCreating(true)}
            className="flex items-center gap-1.5 bg-brand-600 text-white px-4 py-2.5 rounded-full hover:bg-brand-500 transition-colors shadow-lg shadow-brand-600/25 text-sm font-semibold whitespace-nowrap shrink-0"
          >
            <Plus size={18} />
            Create Project
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_320px] gap-6 items-start">
        <div className="min-w-0 order-2 lg:order-1">
        <div className="relative mb-6">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-text-muted" size={18} />
          <input 
            type="text" 
            placeholder="Search projects or technologies..."
            className="w-full pl-11 pr-4 py-3 bg-card border border-border rounded-full focus:outline-none focus:border-brand-500/60 transition-all text-text-primary placeholder:text-text-muted text-sm"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        {isCreating && (
          <div className="bg-card border border-border p-6 rounded-3xl mb-6 animate-in fade-in slide-in-from-top-4">
            <h3 className="font-bold mb-4 text-text-primary">Create New Project</h3>
            <div className="space-y-4">
              <input 
                type="text" 
                placeholder="Project Title"
                className="w-full p-3 bg-surface border-border text-text-primary rounded-lg placeholder:text-text-muted focus:ring-2 focus:ring-brand-500/50 focus:outline-none"
                value={newProject.title}
                onChange={(e) => setNewProject({...newProject, title: e.target.value})}
              />
              <textarea 
                placeholder="What did you build/learn?"
                className="w-full p-3 bg-surface border-border text-text-primary rounded-lg h-24 placeholder:text-text-muted focus:ring-2 focus:ring-brand-500/50 focus:outline-none"
                value={newProject.description}
                onChange={(e) => setNewProject({...newProject, description: e.target.value})}
              />
              <input 
                type="text" 
                placeholder="Tags (comma separated: react, rust, tailwind)"
                className="w-full p-3 bg-surface border-border text-text-primary rounded-lg placeholder:text-text-muted focus:ring-2 focus:ring-brand-500/50 focus:outline-none"
                value={newProject.tags}
                onChange={(e) => setNewProject({...newProject, tags: e.target.value})}
              />
              <input 
                type="text" 
                placeholder="GitHub repo URL (optional, e.g. https://github.com/user/repo)"
                className="w-full p-3 bg-surface border-border text-text-primary rounded-lg placeholder:text-text-muted focus:ring-2 focus:ring-brand-500/50 focus:outline-none"
                value={newProject.github_repo_url}
                onChange={(e) => setNewProject({...newProject, github_repo_url: e.target.value})}
              />
              <div className="flex justify-end gap-2">
                <button 
                  onClick={() => setIsCreating(false)}
                  className="px-4 py-2 text-text-secondary hover:text-text-primary transition-colors"
                >
                  Cancel
                </button>
                <button 
                  onClick={handleCreateProject}
                  className="px-6 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
                >
                  Create Project
                </button>
              </div>
            </div>
          </div>
        )}

        {loading ? (
          <div className="flex flex-col items-center justify-center py-20 text-text-muted">
            <Loader2 className="animate-spin mb-2" size={32} />
            <p>Loading projects...</p>
          </div>
        ) : (
          <div className="space-y-6">
            <AnimatePresence>
              {filteredProjects.map((project) => (
                <motion.div 
                  key={project.id} 
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -20 }}
                  transition={{ duration: 0.3 }}
                  className="bg-card/70 border border-border/70 p-5 md:p-6 rounded-3xl hover:border-brand-500/40 hover:bg-card transition-all duration-300 group"
                >
                {editingId === project.id ? (
                  <div className="space-y-4 animate-in fade-in">
                    <div className="flex justify-between items-center mb-2">
                      <h4 className="font-bold text-text-primary">Edit Project</h4>
                      <button onClick={() => setEditingId(null)} className="p-1 text-slate-400 hover:text-text-primary rounded-md"><X size={18} /></button>
                    </div>
                    <input 
                      type="text" 
                      placeholder="Project Title"
                      className="w-full p-3 bg-surface border-border text-text-primary rounded-lg placeholder:text-text-muted focus:ring-2 focus:ring-brand-500/50 focus:outline-none"
                      value={editProject.title}
                      onChange={(e) => setEditProject({...editProject, title: e.target.value})}
                    />
                    <textarea 
                      placeholder="What did you build/learn?"
                      className="w-full p-3 bg-surface border-border text-text-primary rounded-lg h-24 placeholder:text-text-muted focus:ring-2 focus:ring-brand-500/50 focus:outline-none"
                      value={editProject.description}
                      onChange={(e) => setEditProject({...editProject, description: e.target.value})}
                    />
                    <input 
                      type="text" 
                      placeholder="Tags (comma separated: react, rust, tailwind)"
                      className="w-full p-3 bg-surface border-border text-text-primary rounded-lg placeholder:text-text-muted focus:ring-2 focus:ring-brand-500/50 focus:outline-none"
                      value={editProject.tags}
                      onChange={(e) => setEditProject({...editProject, tags: e.target.value})}
                    />
                    <div className="flex justify-end gap-2 pt-2">
                      <button 
                        onClick={() => setEditingId(null)}
                        className="px-4 py-2 text-text-secondary hover:text-text-primary transition-colors text-sm font-medium"
                      >
                        Cancel
                      </button>
                      <button 
                        onClick={() => handleUpdateProject(project.id)}
                        className="px-4 py-2 bg-brand-600 text-white rounded-lg hover:bg-brand-700 transition-colors flex items-center gap-2 text-sm font-medium shadow-sm shadow-brand-500/20"
                      >
                        <Check size={16} /> Save Changes
                      </button>
                    </div>
                  </div>
                ) : invitingId === project.id ? (
                  <div className="space-y-4 animate-in fade-in">
                    <div className="flex justify-between items-center mb-2">
                      <h4 className="font-bold text-text-primary">Invite Developer</h4>
                      <button onClick={() => { setInvitingId(null); setInviteUsername(''); }} className="p-1 text-slate-400 hover:text-text-primary rounded-md"><X size={18} /></button>
                    </div>
                    <input 
                      type="text" 
                      placeholder="Enter exact username (with or without @)"
                      className="w-full p-3 bg-surface border-border text-text-primary rounded-lg placeholder:text-text-muted focus:ring-2 focus:ring-brand-500/50 focus:outline-none"
                      value={inviteUsername}
                      onChange={(e) => setInviteUsername(e.target.value)}
                    />
                    <div className="flex justify-end gap-2 pt-2">
                      <button 
                        onClick={() => { setInvitingId(null); setInviteUsername(''); }}
                        className="px-4 py-2 text-text-secondary hover:text-text-primary transition-colors text-sm font-medium"
                      >
                        Cancel
                      </button>
                      <button 
                        onClick={() => handleAddMember(project.id)}
                        className="px-4 py-2 bg-brand-600 text-white rounded-lg hover:bg-brand-700 transition-colors flex items-center gap-2 text-sm font-medium shadow-sm shadow-brand-500/20"
                      >
                        <UserPlus size={16} /> Invite
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="flex items-center justify-between mb-4">
                      <div className="flex items-center gap-3">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            if (project.profile && onViewProfile) onViewProfile(project.profile);
                          }}
                          disabled={!project.profile || !onViewProfile}
                          className="w-10 h-10 rounded-full bg-surface border border-border flex items-center justify-center overflow-hidden disabled:cursor-default"
                          title={project.profile ? `View @${project.profile.username} profile` : undefined}
                        >
                          {project.profile?.avatar_url ? (
                            <img src={project.profile.avatar_url} alt="" className="w-full h-full object-cover" />
                          ) : (
                            <UserIcon className="text-text-muted" size={20} />
                          )}
                        </button>
                        <div>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              if (project.profile && onViewProfile) onViewProfile(project.profile);
                            }}
                            disabled={!project.profile || !onViewProfile}
                            className="font-semibold text-text-primary hover:text-brand-500 transition-colors disabled:hover:text-text-primary"
                          >
                            {project.profile?.username}
                          </button>
                          <p className="text-[10px] text-text-muted uppercase tracking-wider font-bold">
                            {project.profile?.unique_id} • {formatDistanceToNow(new Date(project.created_at))} ago
                          </p>
                        </div>
                      </div>
                      
                      {/* Action buttons (only show if logged in user owns the project) */}
                      {profile?.id === project.user_id && (
                        <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                          <button 
                            onClick={(e) => { e.stopPropagation(); setInvitingId(project.id); }}
                            className="p-2 text-slate-400 hover:text-emerald-500 hover:bg-emerald-500/10 rounded-lg transition-colors"
                            title="Add Member"
                            aria-label="Add member"
                          >
                            <UserPlus size={16} />
                          </button>
                          <button 
                            onClick={(e) => { e.stopPropagation(); startEditing(project); }}
                            className="p-2 text-slate-400 hover:text-brand-500 hover:bg-brand-500/10 rounded-lg transition-colors"
                            title="Edit Project"
                          >
                            <Edit2 size={16} />
                          </button>
                          {confirmDeleteId === project.id ? (
                            <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                              <button 
                                onClick={() => handleDeleteProject(project.id)}
                                className="px-2.5 py-1 text-xs font-bold text-white bg-red-500 hover:bg-red-600 rounded-md transition-colors"
                              >
                                Delete
                              </button>
                              <button 
                                onClick={() => setConfirmDeleteId(null)}
                                className="px-2.5 py-1 text-xs font-bold text-text-secondary hover:text-text-primary bg-surface border border-border rounded-md transition-colors"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button 
                              onClick={(e) => { e.stopPropagation(); setConfirmDeleteId(project.id); }}
                              className="p-2 text-slate-400 hover:text-red-500 hover:bg-red-500/10 rounded-lg transition-colors"
                              title="Delete Project"
                            >
                              <Trash2 size={16} />
                            </button>
                          )}
                        </div>
                      )}

                      {/* Leave button for members (not the owner) */}
                      {profile?.id && profile.id !== project.user_id && (
                        <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                          {confirmLeaveId === project.id ? (
                            <div className="flex items-center gap-1">
                              <button
                                onClick={() => handleLeaveProject(project.id)}
                                disabled={leavingId === project.id}
                                className="px-2.5 py-1.5 text-xs font-bold text-white bg-red-500 hover:bg-red-600 rounded-full transition-colors disabled:opacity-60 flex items-center gap-1"
                              >
                                {leavingId === project.id && <Loader2 size={12} className="animate-spin" />}
                                Leave
                              </button>
                              <button
                                onClick={() => setConfirmLeaveId(null)}
                                className="px-2.5 py-1.5 text-xs font-bold text-text-secondary hover:text-text-primary bg-surface border border-border rounded-full transition-colors"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              onClick={() => setConfirmLeaveId(project.id)}
                              className="flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-text-secondary hover:text-red-400 bg-surface hover:bg-red-500/10 border border-border rounded-full transition-colors"
                              title="Leave Project"
                              aria-label={`Leave ${project.title}`}
                            >
                              <LogOut size={13} />
                              Leave
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="cursor-pointer" onClick={() => onProjectSelect && onProjectSelect(project)}>
                      <h3 className="text-xl font-bold mb-2 text-text-primary group-hover:text-brand-500 transition-colors">{project.title}</h3>
                      <p className="text-text-secondary mb-5 leading-relaxed text-sm whitespace-pre-wrap">{project.description}</p>
                      {project.github_repo_url && (
                        <a
                          href={project.github_repo_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 text-xs font-bold text-text-secondary hover:text-brand-500 mb-3 transition-colors"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <Github size={14} />
                          {project.github_repo_url.replace('https://github.com/', '')}
                        </a>
                      )}
                    </div>

                    <div className="flex items-center justify-between mt-4">
                      <div className="flex flex-wrap gap-2 items-center">
                        {project.tags.map(tag => (
                          <span key={tag} className="flex items-center gap-1 px-3 py-1 bg-brand-500/10 border border-brand-500/20 text-brand-600 dark:text-brand-400 rounded-full text-xs font-semibold backdrop-blur-sm">
                            <Tag size={12} />
                            {tag}
                          </span>
                        ))}
                      </div>
                      
                      <button 
                        onClick={() => onProjectSelect && onProjectSelect(project)}
                        className="flex items-center gap-2 text-xs font-bold text-brand-500 hover:text-brand-500 bg-brand-500/10 hover:bg-brand-500/20 border border-brand-500/20 px-3.5 py-1.5 rounded-full transition-colors"
                      >
                        <MessageSquare size={14} /> Updates & Chat
                      </button>
                    </div>
                  </>
                )}
                </motion.div>
              ))}
            </AnimatePresence>
            
            {filteredProjects.length === 0 && (
              <div className="text-center py-10 text-text-muted">
                <p>{invites.length > 0 ? 'No projects yet. Accept an invitation or create one.' : 'No projects found. Create one to get started!'}</p>
              </div>
            )}
          </div>
        )}
        </div>

        {/* Right side: project invitations sent to me (hidden on mobile) */}
        <aside className="hidden md:block order-1 lg:order-2 bg-card/70 border border-border/70 rounded-3xl p-4 md:p-5 lg:sticky lg:top-20">
          <h3 className="text-sm font-bold text-text-muted uppercase tracking-wider mb-3 flex items-center gap-2">
            <UserPlus size={14} /> Invitations
            {invites.length > 0 && (
              <span className="bg-brand-600 text-white text-[10px] font-bold px-1.5 py-0.5 rounded-full">{invites.length}</span>
            )}
          </h3>
          {invites.length === 0 ? (
            <p className="text-xs text-text-muted leading-relaxed">
              No invitations right now. When a project owner invites you, the invitation shows here.
            </p>
          ) : (
            <div className="space-y-3">
              {invites.map(inv => (
                <InviteCard
                  key={inv.project_id}
                  invite={inv}
                  busy={busyInvite === inv.project_id}
                  onAccept={() => handleRespondInvite(inv, true)}
                  onDecline={() => handleRespondInvite(inv, false)}
                  showAcceptHint
                  showTagIcon
                />
              ))}
            </div>
          )}
        </aside>
        </div>
      </div>
    </div>
  );
};
