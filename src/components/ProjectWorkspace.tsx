import React, { useEffect, useState, useRef } from 'react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { Project, Profile } from '../types';
import { MessageSquare, Send, Loader2, ArrowLeft, X, Image as ImageIcon, Mic, Paperclip, Play, Pause, Download, Volume2, UserMinus, LogOut, Clock } from 'lucide-react';
import { Chat } from './Chat';
import { formatDistanceToNow } from 'date-fns';
import { motion, AnimatePresence } from 'framer-motion';
import { uploadToCloudinary } from '../lib/cloudinary';

interface ProjectWorkspaceProps {
  project: Project;
  onBack: () => void;
}

interface Update {
  id: string;
  content: string;
  created_at: string;
  user_id: string;
  type: string;
  media_url?: string;
  profile?: Profile;
}

const VoiceMessage: React.FC<{ url: string }> = ({ url }) => {
  const [playing, setPlaying] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [progress, setProgress] = useState(0);

  const togglePlay = () => {
    if (!audioRef.current) return;
    if (playing) {
      audioRef.current.pause();
    } else {
      audioRef.current.play();
    }
  };

  const onTimeUpdate = () => {
    if (audioRef.current && audioRef.current.duration) {
      setProgress((audioRef.current.currentTime / audioRef.current.duration) * 100);
    }
  };

  return (
    <div className="flex items-center gap-3 py-2 bg-surface border border-border rounded-lg px-4 mt-2 max-w-sm">
      <button 
        onClick={togglePlay}
        className="p-2 rounded-full flex items-center justify-center bg-brand-100 hover:bg-brand-200 text-brand-600 transition-colors"
      >
        {playing ? <Pause size={16} fill="currentColor" /> : <Play size={16} fill="currentColor" />}
      </button>
      <div className="flex-1 min-w-[120px]">
        <div className="h-1.5 w-full bg-border rounded-full overflow-hidden">
          <div 
            className="h-full bg-brand-600 transition-all duration-100" 
            style={{ width: `${progress}%` }} 
          />
        </div>
      </div>
      <Volume2 size={14} className="text-text-muted" />
      <audio 
        ref={audioRef} 
        src={url} 
        onPlay={() => setPlaying(true)} 
        onPause={() => setPlaying(false)}
        onEnded={() => { setPlaying(false); setProgress(0); }}
        onTimeUpdate={onTimeUpdate}
        className="hidden" 
      />
    </div>
  );
};

export const ProjectWorkspace: React.FC<ProjectWorkspaceProps> = ({ project, onBack }) => {
  const { profile } = useAuth();
  const { toast } = useToast();
  const [updates, setUpdates] = useState<Update[]>([]);
  const [newUpdate, setNewUpdate] = useState('');
  const [loading, setLoading] = useState(true);
  const [posting, setPosting] = useState(false);
  const [isChatOpen, setIsChatOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [members, setMembers] = useState<any[]>([]);
  const [roleDrafts, setRoleDrafts] = useState<Record<string, string>>({});
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [memberBusy, setMemberBusy] = useState(false);

  // Media states
  const [uploading, setUploading] = useState(false);
  const [selectedImageFile, setSelectedImageFile] = useState<File | null>(null);
  const [selectedImagePreview, setSelectedImagePreview] = useState<string | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingTime, setRecordingTime] = useState(0);
  
  const mediaRecorder = useRef<MediaRecorder | null>(null);
  const audioChunks = useRef<Blob[]>([]);
  const recordingTimerRef = useRef<NodeJS.Timeout | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    fetchUpdates();
    fetchMembers();

    // Release the microphone if the user leaves the workspace while recording
    return () => {
      if (recordingTimerRef.current) clearInterval(recordingTimerRef.current);
      mediaRecorder.current?.stop();
      mediaStreamRef.current?.getTracks().forEach(t => t.stop());
      mediaStreamRef.current = null;
    };
  }, [project.id]);

  // Keep the team list fresh: when an invited user accepts, they leave
  // "Pending Invites" and join "Team Members" without a reload.
  useEffect(() => {
    const channel = supabase
      .channel(`workspace-members:${project.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'project_members', filter: `project_id=eq.${project.id}` },
        () => { fetchMembers(); }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [project.id]);

  async function fetchMembers() {
    const { data, error } = await supabase
      .from('project_members')
      .select('*, profile:profiles(*)')
      .eq('project_id', project.id);

    if (error) {
      console.error('Error fetching members:', error);
      return;
    }
    if (data) {
      setMembers(data);
    }
  }

  const isOwner = !!profile && profile.id === project.user_id;

  const handleRemoveMember = async (userId: string) => {
    if (!isOwner || memberBusy) return;
    setMemberBusy(true);
    const { error } = await supabase
      .from('project_members')
      .delete()
      .eq('project_id', project.id)
      .eq('user_id', userId);
    setMemberBusy(false);
    setConfirmRemoveId(null);

    if (error) {
      toast.error('Could not remove the member. Please try again.');
      console.error('Remove member failed:', error);
      return;
    }
    toast.success('Member removed.');
    fetchMembers();
  };

  const handleLeaveProject = async () => {
    if (!profile || memberBusy || isOwner) return;
    setMemberBusy(true);
    const { error } = await supabase
      .from('project_members')
      .delete()
      .eq('project_id', project.id)
      .eq('user_id', profile.id);
    setMemberBusy(false);
    setConfirmLeave(false);

    if (error) {
      toast.error('Could not leave the project. Please try again.');
      console.error('Leave project failed:', error);
      return;
    }
    toast.success('You left the project.');
    window.dispatchEvent(new Event('devcollab:projects-changed'));
    onBack();
  };

  const saveRole = async (userId: string, currentRole: string) => {
    const draft = (roleDrafts[userId] ?? currentRole ?? 'contributor').trim();
    const nextRole = draft || 'contributor';

    // Nothing changed: just clear the draft
    if (nextRole === (currentRole || 'contributor')) {
      setRoleDrafts(prev => {
        const next = { ...prev };
        delete next[userId];
        return next;
      });
      return;
    }

    const { error } = await supabase
      .from('project_members')
      .update({ role: nextRole })
      .eq('project_id', project.id)
      .eq('user_id', userId);

    if (error) {
      toast.error('Failed to save the role. Please try again.');
      console.error('Role update failed:', error);
      return;
    }

    setRoleDrafts(prev => {
      const next = { ...prev };
      delete next[userId];
      return next;
    });
    fetchMembers();
    toast.success('Role saved.');
  };

  async function fetchUpdates() {
    setLoading(true);
    const { data, error } = await supabase
      .from('project_updates')
      .select('*, profile:profiles(*)')
      .eq('project_id', project.id)
      .order('created_at', { ascending: false });

    if (!error && data) {
      setUpdates(data);
    } else if (error) {
      console.error('Error fetching updates:', error);
    }
    setLoading(false);
  }

  const handleImageSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSelectedImageFile(file);
    setSelectedImagePreview(URL.createObjectURL(file));
    setSelectedFile(null); // Clear other file
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSelectedFile(file);
    setSelectedImageFile(null); // Clear image
    setSelectedImagePreview(null);
  };

  const cancelSelection = () => {
    setSelectedImageFile(null);
    if (selectedImagePreview) URL.revokeObjectURL(selectedImagePreview);
    setSelectedImagePreview(null);
    setSelectedFile(null);
  };

  const toggleRecording = async () => {
    if (isRecording) {
      mediaRecorder.current?.stop();
      setIsRecording(false);
      if (recordingTimerRef.current) clearInterval(recordingTimerRef.current);
      setRecordingTime(0);
    } else {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        mediaRecorder.current = new MediaRecorder(stream);
        audioChunks.current = [];

        mediaRecorder.current.ondataavailable = (e) => {
          audioChunks.current.push(e.data);
        };

        mediaRecorder.current.onstop = async () => {
          const audioBlob = new Blob(audioChunks.current, { type: 'audio/webm' });
          // Release the microphone as soon as recording ends
          mediaStreamRef.current?.getTracks().forEach(t => t.stop());
          mediaStreamRef.current = null;
          await uploadAndPost('voice', audioBlob);
        };

        mediaStreamRef.current = stream;
        mediaRecorder.current.start();
        setIsRecording(true);
        setRecordingTime(0);
        recordingTimerRef.current = setInterval(() => {
          setRecordingTime(prev => prev + 1);
        }, 1000);
      } catch (err) {
        console.error('Error accessing microphone:', err);
        toast.error('Could not access the microphone. Check your browser permission.');
      }
    }
  };

  async function uploadAndPost(type: 'text' | 'image' | 'voice' | 'file', fileBlob?: Blob | File) {
    if (!profile) return;
    setPosting(true);
    setUploading(true);

    try {
      let mediaUrl = '';
      if (fileBlob) {
        const uploadType = type === 'voice' ? 'video' : (type === 'image' ? 'image' : 'raw');
        mediaUrl = await uploadToCloudinary(fileBlob, uploadType);
      } else if (selectedImageFile) {
        mediaUrl = await uploadToCloudinary(selectedImageFile, 'image');
        type = 'image';
      } else if (selectedFile) {
        mediaUrl = await uploadToCloudinary(selectedFile, 'raw');
        type = 'file';
      }

      const { error } = await supabase.from('project_updates').insert([
        {
          project_id: project.id,
          user_id: profile.id,
          content: newUpdate.trim() || (type === 'voice' ? 'Voice Update' : type === 'file' ? selectedFile?.name : 'Update'),
          type: type,
          media_url: mediaUrl || null,
        },
      ]);

      if (!error) {
        setNewUpdate('');
        cancelSelection();
        fetchUpdates();
        toast.success('Update posted.');
      } else {
        console.error('Error posting update:', error);
        toast.error('Failed to post the update. Please try again.');
      }
    } catch (err) {
      console.error('Upload or post failed:', err);
      toast.error('Failed to upload or post the update. Please try again.');
    } finally {
      setPosting(false);
      setUploading(false);
    }
  }

  const formatTime = (seconds: number) => {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${m}:${s.toString().padStart(2, '0')}`;
  };

  return (
    <div className="h-full flex flex-col relative bg-background text-text-primary">
      {/* Header */}
      <div className="p-3 md:px-4 md:pt-0 flex items-center gap-3 sticky top-0 z-10">
        <button 
          onClick={onBack}
          className="w-10 h-10 rounded-full bg-card border border-border flex items-center justify-center text-text-secondary hover:text-text-primary hover:border-brand-500/40 transition-colors shrink-0"
          aria-label="Back to projects"
        >
          <ArrowLeft size={18} />
        </button>
        <div className="min-w-0">
          <h2 className="text-lg md:text-xl font-bold truncate leading-tight">{project.title}</h2>
          <p className="text-xs text-text-muted">Project Workspace</p>
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 flex flex-row overflow-hidden min-w-0">
        {/* Left: Feed */}
        <div className="flex-1 min-w-0 overflow-y-auto p-3 md:p-4 space-y-5">
        {/* Post Update Box */}
        <div className="bg-card border border-border/70 rounded-3xl p-4 md:p-5 shadow-sm">
          <h3 className="font-bold text-sm mb-3 text-text-primary uppercase tracking-wider">Share an Update</h3>
          
          {selectedImagePreview && (
            <div className="relative inline-block mb-3">
              <img src={selectedImagePreview} alt="Preview" className="h-32 w-auto rounded-lg object-cover border border-border" />
              <button 
                onClick={cancelSelection}
                className="absolute -top-2 -right-2 bg-red-500 text-white rounded-full p-1 hover:bg-red-600 transition-colors"
              >
                <X size={14} />
              </button>
            </div>
          )}

          {selectedFile && (
            <div className="flex items-center gap-2 mb-3 bg-surface p-2 rounded-lg border border-border max-w-sm">
              <Paperclip size={16} className="text-text-muted" />
              <span className="text-sm text-text-primary truncate flex-1">{selectedFile.name}</span>
              <button 
                onClick={cancelSelection}
                className="text-text-muted hover:text-red-500 transition-colors"
              >
                <X size={14} />
              </button>
            </div>
          )}

          {isRecording && (
            <div className="flex items-center gap-3 mb-3 bg-red-500/10 text-red-500 p-2 rounded-lg border border-red-500/20 max-w-sm">
              <div className="w-2 h-2 bg-red-500 rounded-full animate-pulse" />
              <span className="text-sm font-medium">Recording: {formatTime(recordingTime)}</span>
              <button 
                onClick={toggleRecording}
                className="ml-auto text-sm font-bold hover:underline"
              >
                Stop & Send
              </button>
            </div>
          )}

          <textarea
            placeholder="What's the latest on this project?"
            className="w-full p-3.5 bg-surface border border-border rounded-2xl text-sm text-text-primary placeholder:text-text-muted focus:outline-none focus:border-brand-500/60 h-24 resize-none transition-colors"
            value={newUpdate}
            onChange={(e) => setNewUpdate(e.target.value)}
            onPaste={(e) => {
              const file = e.clipboardData.files[0];
              if (file && file.type.startsWith('image/')) {
                setSelectedImageFile(file);
                setSelectedImagePreview(URL.createObjectURL(file));
                setSelectedFile(null);
              }
            }}
          />
          
          <div className="flex justify-between items-center mt-2">
            <div className="flex items-center gap-2">
              {/* Image Upload */}
              <label className="p-2 hover:bg-surface rounded-full cursor-pointer text-text-muted hover:text-brand-500 transition-colors">
                <input type="file" accept="image/*" className="hidden" onChange={handleImageSelect} />
                <ImageIcon size={20} />
              </label>
              
              {/* File Upload */}
              <label className="p-2 hover:bg-surface rounded-full cursor-pointer text-text-muted hover:text-brand-500 transition-colors">
                <input type="file" className="hidden" onChange={handleFileSelect} />
                <Paperclip size={20} />
              </label>
              
              {/* Voice Record */}
              <button
                onClick={toggleRecording}
                className={`p-2 rounded-full transition-colors ${
                  isRecording 
                    ? 'bg-red-500 text-white hover:bg-red-600' 
                    : 'text-text-muted hover:bg-surface hover:text-brand-500'
                }`}
              >
                <Mic size={20} />
              </button>
            </div>

            <button
              onClick={() => uploadAndPost('text')}
              disabled={posting || uploading || (!newUpdate.trim() && !selectedImageFile && !selectedFile && !isRecording)}
              className="flex items-center gap-2 px-5 py-2 bg-brand-600 text-white rounded-full hover:bg-brand-500 text-sm font-semibold transition-colors disabled:bg-brand-600/60 disabled:text-white/80 shadow-lg shadow-brand-600/25"
            >
              {(posting || uploading) ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
              Post Update
            </button>
          </div>
        </div>

        {/* Updates List */}
        <div className="space-y-4">
          <h3 className="font-bold text-sm text-text-muted uppercase tracking-wider">Project Feed</h3>
          {loading ? (
            <div className="flex justify-center py-10">
              <Loader2 className="animate-spin text-brand-500" size={24} />
            </div>
          ) : updates.length === 0 ? (
            <div className="text-center py-10 text-text-muted text-sm border border-dashed border-border rounded-lg">
              No updates yet. Be the first to post something!
            </div>
          ) : (
            <AnimatePresence>
              {updates.map((update) => (
                <motion.div 
                  key={update.id} 
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -20 }}
                  transition={{ duration: 0.3 }}
                  className="bg-card/80 border border-border/70 rounded-3xl p-5 hover:border-brand-500/30 transition-all duration-300 shadow-sm"
                >
                  <div className="flex items-start gap-4">
                    <div className="w-10 h-10 rounded-full bg-gradient-to-tr from-brand-600 to-brand-400 flex items-center justify-center text-white font-bold text-sm shrink-0">
                      {update.profile?.username?.charAt(0).toUpperCase() || '?'}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between mb-1">
                        <span className="text-sm font-bold text-text-primary">@{update.profile?.username || 'unknown'}</span>
                        <span className="text-xs text-text-muted">
                          {formatDistanceToNow(new Date(update.created_at), { addSuffix: true })}
                        </span>
                      </div>
                      
                      <p className="text-sm text-text-secondary whitespace-pre-wrap leading-relaxed">
                        {update.content}
                      </p>
  
                      {/* Render Media */}
                      {update.type === 'image' && update.media_url && (
                        <div className="mt-3">
                          <img src={update.media_url} alt="Update" className="max-h-64 w-auto rounded-lg border border-border" />
                        </div>
                      )}
  
                      {update.type === 'voice' && update.media_url && (
                        <VoiceMessage url={update.media_url} />
                      )}
  
                      {update.type === 'file' && update.media_url && (
                        <div className="mt-2">
                          <a 
                            href={update.media_url} 
                            target="_blank" 
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-2 bg-surface border border-border rounded-lg px-4 py-2 text-sm text-brand-500 hover:text-brand-600 transition-colors"
                          >
                            <Download size={14} />
                            <span>Download Attachment</span>
                          </a>
                        </div>
                      )}
                    </div>
                  </div>
                </motion.div>
              ))}
            </AnimatePresence>
          )}
        </div>
      </div>

        {/* Right: Sidebar */}
        <div className="hidden md:block w-80 shrink-0 bg-card/50 border border-border/60 rounded-3xl p-4 overflow-y-auto m-4 ml-0">
          <h3 className="font-bold text-sm mb-4 text-text-muted uppercase tracking-wider">Team Members</h3>
          <div className="space-y-4">
            {/* Leader */}
            <div className="flex items-center gap-3 bg-surface/50 p-3 rounded-xl border border-border/50">
              <div className="w-10 h-10 rounded-full bg-gradient-to-tr from-brand-600 to-brand-400 flex items-center justify-center text-white font-bold text-sm">
                {project.profile?.username?.charAt(0).toUpperCase() || '?'}
              </div>
              <div className="flex-1">
                <p className="text-sm font-bold text-text-primary">@{project.profile?.username || 'unknown'}</p>
                <p className="text-xs text-brand-500 font-semibold">Leader</p>
              </div>
            </div>

            {/* Accepted Members */}
            {members.filter(m => m.user_id !== project.user_id && m.status !== 'pending').map(member => (
              <div key={member.user_id} className="flex items-center gap-3 bg-surface/50 p-3 rounded-xl border border-border/50">
                <div className="w-10 h-10 rounded-full bg-card border border-border overflow-hidden flex items-center justify-center text-text-muted font-bold text-sm shrink-0">
                  {member.profile?.avatar_url ? (
                    <img src={member.profile.avatar_url} alt="" className="w-full h-full object-cover" />
                  ) : (
                    member.profile?.username?.charAt(0).toUpperCase() || '?'
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-bold text-text-primary truncate">@{member.profile?.username || 'unknown'}</p>
                  {isOwner ? (
                    <input 
                      type="text"
                      value={roleDrafts[member.user_id] ?? member.role ?? 'contributor'}
                      onChange={(e) => setRoleDrafts(prev => ({ ...prev, [member.user_id]: e.target.value }))}
                      onBlur={() => saveRole(member.user_id, member.role || 'contributor')}
                      onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
                      maxLength={40}
                      aria-label={`Role for ${member.profile?.username || 'member'}`}
                      className="text-xs text-brand-500 font-semibold bg-transparent border-none focus:outline-none focus:ring-1 focus:ring-brand-500/20 rounded px-1 -mx-1"
                    />
                  ) : (
                    <p className="text-xs text-text-secondary font-semibold">{member.role || 'contributor'}</p>
                  )}
                </div>
                {isOwner && (
                  confirmRemoveId === member.user_id ? (
                    <div className="flex flex-col gap-1 shrink-0">
                      <button
                        onClick={() => handleRemoveMember(member.user_id)}
                        disabled={memberBusy}
                        className="px-2 py-1 text-[11px] font-bold text-white bg-red-500 hover:bg-red-600 rounded-md disabled:opacity-60"
                      >
                        Remove
                      </button>
                      <button
                        onClick={() => setConfirmRemoveId(null)}
                        className="px-2 py-1 text-[11px] font-bold text-text-secondary bg-card border border-border rounded-md"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      onClick={() => setConfirmRemoveId(member.user_id)}
                      className="p-1.5 text-text-muted hover:text-red-400 hover:bg-red-500/10 rounded-lg transition-colors shrink-0"
                      title={`Remove @${member.profile?.username || 'member'}`}
                      aria-label={`Remove ${member.profile?.username || 'member'}`}
                    >
                      <UserMinus size={15} />
                    </button>
                  )
                )}
              </div>
            ))}

            {/* Pending invites (owner only) */}
            {isOwner && members.filter(m => m.status === 'pending').length > 0 && (
              <div className="space-y-3 pt-4 border-t border-border/60">
                <h4 className="text-xs font-bold text-text-muted uppercase tracking-wider flex items-center gap-1.5">
                  <Clock size={12} /> Pending Invites
                </h4>
                {members.filter(m => m.status === 'pending').map(member => (
                  <div key={member.user_id} className="flex items-center gap-3 bg-surface/40 p-3 rounded-xl border border-dashed border-border/70">
                    <div className="w-9 h-9 rounded-full bg-card border border-border overflow-hidden flex items-center justify-center text-text-muted font-bold text-xs shrink-0">
                      {member.profile?.username?.charAt(0).toUpperCase() || '?'}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold text-text-secondary truncate">@{member.profile?.username || 'unknown'}</p>
                      <p className="text-[11px] text-text-muted">Waiting for a reply</p>
                    </div>
                    <button
                      onClick={() => handleRemoveMember(member.user_id)}
                      disabled={memberBusy}
                      className="px-2.5 py-1 text-[11px] font-bold text-red-400 hover:text-red-300 bg-red-500/10 border border-red-500/20 rounded-full disabled:opacity-60 shrink-0"
                      title="Cancel invite"
                      aria-label={`Cancel invite for @${member.profile?.username || 'member'}`}
                    >
                      Cancel invite
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Leave project: members only (the owner cannot leave own project) */}
          {profile && !isOwner && (
            <div className="mt-5 pt-4 border-t border-border/60">
              {confirmLeave ? (
                <div className="flex items-center gap-2">
                  <button
                    onClick={handleLeaveProject}
                    disabled={memberBusy}
                    className="flex-1 flex items-center justify-center gap-1.5 py-2 text-xs font-bold text-white bg-red-500 hover:bg-red-600 rounded-full disabled:opacity-60"
                  >
                    {memberBusy && <Loader2 size={12} className="animate-spin" />}
                    Leave project
                  </button>
                  <button
                    onClick={() => setConfirmLeave(false)}
                    className="px-3 py-2 text-xs font-bold text-text-secondary bg-surface border border-border rounded-full"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  onClick={() => setConfirmLeave(true)}
                  className="w-full flex items-center justify-center gap-1.5 py-2 text-xs font-semibold text-text-secondary hover:text-red-400 bg-surface hover:bg-red-500/10 border border-border rounded-full transition-colors"
                >
                  <LogOut size={13} /> Leave project
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Floating Chat Button */}
      {!isChatOpen && (
        <button
          onClick={() => setIsChatOpen(true)}
          className="fixed bottom-[92px] md:bottom-6 right-4 md:right-6 p-3.5 md:p-4 bg-brand-600 text-white rounded-full shadow-2xl shadow-brand-600/30 hover:bg-brand-500 transition-all transform hover:scale-105 z-40 flex items-center gap-2"
        >
          <MessageSquare size={24} />
          <span className="font-medium text-sm">Project Chat</span>
          {unreadCount > 0 && (
            <div className="absolute -top-2 -right-2 bg-red-500 text-white text-xs font-bold w-6 h-6 rounded-full flex items-center justify-center border-2 border-surface shadow-lg">
              {unreadCount}
            </div>
          )}
        </button>
      )}

      {/* Floating Chat Window */}
        <div className={`fixed inset-x-2 top-16 bottom-[80px] md:inset-x-auto md:left-auto md:bottom-6 md:right-6 md:w-[400px] md:h-[600px] md:top-auto bg-surface border border-border rounded-3xl shadow-2xl z-50 flex flex-col overflow-hidden animate-in fade-in slide-in-from-bottom-4 ${isChatOpen ? 'flex' : 'hidden'}`}>
          <div className="p-4 border-b border-border/50 flex justify-between items-center bg-card">
            <div>
              <h4 className="font-bold text-sm text-text-primary">Project Chat</h4>
              <p className="text-xs text-text-muted">{project.title}</p>
            </div>
            <button 
              onClick={() => setIsChatOpen(false)}
              className="p-2 hover:bg-surface rounded-full transition-colors text-text-muted hover:text-text-primary"
            >
              <X size={18} />
            </button>
          </div>
          <div className="flex-1 overflow-hidden">
            <Chat channelId={project.id} title={project.title} isVisible={isChatOpen} onUnreadChange={setUnreadCount} />
          </div>
        </div>
    </div>
  );
};
