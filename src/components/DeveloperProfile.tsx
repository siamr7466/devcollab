import React from 'react';
import { Profile } from '../types';
import { UserAvatar } from './UserAvatar';
import { GitHubProfilePanel } from './GitHubProfilePanel';
import { ArrowLeft, Calendar, Award, Globe, Github, Twitter, Linkedin, ExternalLink, Link2 } from 'lucide-react';

interface DeveloperProfileProps {
  profile: Profile;
  onBack: () => void;
}

/** Read-only profile view for any developer. Anyone can see expertise, info and GitHub data. */
export const DeveloperProfile: React.FC<DeveloperProfileProps> = ({ profile, onBack }) => {
  const expertise = profile.expertise || [];
  const socialLinks = profile.social_links || {};
  const githubUrl = profile.github_username ? `https://github.com/${profile.github_username}` : null;

  return (
    <div className="max-w-4xl mx-auto p-3 md:p-8">
      <button
        onClick={onBack}
        className="inline-flex items-center gap-2 text-sm font-semibold text-text-secondary hover:text-text-primary mb-4 transition-colors"
      >
        <ArrowLeft size={16} /> Back
      </button>

      <div className="space-y-4 md:space-y-6">
        {/* One profile card: header, expertise, social links and GitHub */}
        <div className="bg-card/70 border border-border/70 rounded-3xl overflow-hidden">
          {/* Header */}
          <div className="h-24 md:h-28 bg-gradient-to-r from-brand-600 via-brand-500 to-brand-700" />
          <div className="px-4 md:px-8 pb-5 md:pb-6">
            <div className="flex flex-col sm:flex-row sm:items-end gap-3 -mt-10 md:-mt-12">
              <UserAvatar
                src={profile.avatar_url}
                name={profile.full_name || profile.username}
                className="w-20 h-20 md:w-24 md:h-24 rounded-2xl border-4 border-card shrink-0 text-3xl"
              />
              <div className="flex-1 min-w-0 sm:pb-1">
                <h1 className="text-xl md:text-2xl font-bold text-text-primary truncate">
                  {profile.full_name || 'Anonymous Developer'}
                </h1>
                <p className="text-text-muted text-xs md:text-sm font-medium truncate">@{profile.username}</p>
              </div>
              {githubUrl && (
                <a
                  href={githubUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-1.5 text-xs font-bold text-white bg-[#24292e] hover:bg-[#1b1f23] px-4 py-2 rounded-full transition-colors shrink-0"
                >
                  <Github size={14} /> GitHub profile <ExternalLink size={11} />
                </a>
              )}
            </div>

            <p className={`text-sm leading-relaxed mt-4 ${profile.bio ? 'text-text-secondary' : 'text-text-muted'}`}>
              {profile.bio || 'No bio provided yet.'}
            </p>

            <div className="flex flex-wrap items-center gap-2 mt-4 text-xs">
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-surface border border-border/70 text-text-secondary">
                <Calendar size={12} className="text-text-muted" /> Joined {new Date(profile.created_at).toLocaleDateString()}
              </span>
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-surface border border-border/70 text-text-secondary font-mono">
                <Award size={12} className="text-text-muted" /> ID: {profile.unique_id}
              </span>
              {githubUrl && (
                <a
                  href={githubUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-brand-500/10 border border-brand-500/20 text-brand-500 font-semibold hover:bg-brand-500/20 transition-colors"
                >
                  <Github size={12} /> @{profile.github_username} <ExternalLink size={10} />
                </a>
              )}
            </div>
          </div>

          {/* Expertise + Social links */}
          <div className="border-t border-border/70 px-4 md:px-8 py-5 md:py-6 grid grid-cols-1 md:grid-cols-2 gap-5 md:gap-8">
            <div>
              <h3 className="text-xs font-bold text-text-muted uppercase tracking-wider mb-3">Expertise</h3>
              {expertise.length === 0 ? (
                <p className="text-sm text-text-muted">No expertise added yet.</p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {expertise.map(tag => (
                    <span key={tag} className="inline-flex items-center gap-1 bg-brand-500/10 text-brand-500 text-xs font-semibold px-2.5 py-1 rounded-full border border-brand-500/20">
                      {tag}
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div>
              <h3 className="text-xs font-bold text-text-muted uppercase tracking-wider mb-3">Social Links</h3>
              {Object.entries(socialLinks).length === 0 ? (
                <p className="text-sm text-text-muted">No social links added yet.</p>
              ) : (
                <div className="space-y-2">
                  {Object.entries(socialLinks).map(([key, value]) => {
                    const Icon = key.toLowerCase().includes('github') ? Github :
                      key.toLowerCase().includes('twitter') ? Twitter :
                      key.toLowerCase().includes('linkedin') ? Linkedin : Globe;
                    return (
                      <a
                        key={key}
                        href={value}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center gap-3 bg-surface p-2.5 rounded-xl border border-border/50 hover:border-brand-500/40 transition-colors min-w-0"
                      >
                        <Icon size={16} className="text-text-muted shrink-0" />
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-text-primary capitalize truncate">{key}</p>
                          <p className="text-xs text-brand-500 truncate">{value}</p>
                        </div>
                      </a>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* GitHub */}
          <div className="border-t border-border/70 px-4 md:px-8 py-5 md:py-6">
            <h3 className="text-xs font-bold text-text-muted uppercase tracking-wider mb-4">GitHub</h3>
            {profile.github_username ? (
              <GitHubProfilePanel username={profile.github_username} />
            ) : (
              <div className="flex flex-col items-center text-center gap-3 py-8">
                <div className="w-12 h-12 rounded-2xl bg-brand-500/10 border border-brand-500/20 flex items-center justify-center text-brand-500">
                  <Link2 size={22} />
                </div>
                <p className="text-sm text-text-secondary max-w-sm">
                  This developer has not linked GitHub yet. Link up with GitHub to sync profile, repos and contributions.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
