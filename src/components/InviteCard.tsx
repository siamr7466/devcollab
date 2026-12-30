import React from 'react';
import { Loader2, Check, X, Tag } from 'lucide-react';
import { ProjectInvite } from '../types';

interface InviteCardProps {
  invite: ProjectInvite;
  busy: boolean;
  onAccept: () => void | Promise<void>;
  onDecline: () => void | Promise<void>;
  showAcceptHint?: boolean;
  showTagIcon?: boolean;
}

export const InviteCard: React.FC<InviteCardProps> = ({
  invite,
  busy,
  onAccept,
  onDecline,
  showAcceptHint = false,
  showTagIcon = false,
}) => {
  const project = invite.project!;

  return (
    <div className="bg-surface border border-border/70 rounded-2xl p-3.5">
      <p className="text-sm font-bold text-text-primary truncate">{project.title}</p>
      <p className="text-[11px] text-text-muted mt-0.5">
        Invited by @{project.profile?.username || 'project owner'}
      </p>
      <p className="text-xs text-text-secondary mt-2 leading-relaxed whitespace-pre-wrap line-clamp-4">
        {project.description || 'No description.'}
      </p>
      {project.tags?.length > 0 && (
        <div className="flex flex-wrap gap-1.5 mt-2.5">
          {project.tags.map(tag => (
            <span
              key={tag}
              className="flex items-center gap-1 px-2 py-0.5 bg-brand-500/10 border border-brand-500/20 text-brand-600 dark:text-brand-400 rounded-full text-[10px] font-semibold"
            >
              {showTagIcon && <Tag size={10} />}
              {tag}
            </span>
          ))}
        </div>
      )}
      {showAcceptHint && (
        <p className="text-[11px] text-text-muted mt-2.5">
          Accept to see the project group, chat, and updates.
        </p>
      )}
      <div className="flex items-center gap-2 mt-3">
        <button
          onClick={onAccept}
          disabled={busy}
          className="flex-1 flex items-center justify-center gap-1 text-xs font-bold text-white bg-brand-600 hover:bg-brand-700 px-3 py-2 rounded-full transition-colors disabled:opacity-60"
        >
          {busy ? <Loader2 size={12} className="animate-spin" /> : <Check size={12} />}
          Accept
        </button>
        <button
          onClick={onDecline}
          disabled={busy}
          className="flex-1 flex items-center justify-center gap-1 text-xs font-bold text-text-secondary bg-card hover:bg-surface px-3 py-2 rounded-full border border-border transition-colors disabled:opacity-60"
        >
          <X size={12} />
          Decline
        </button>
      </div>
    </div>
  );
};