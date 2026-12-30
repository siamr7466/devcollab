import React, { useEffect, useMemo, useState } from 'react';
import {
  fetchGitHubPublicData,
  fetchGitHubContributions,
  GitHubPublicData,
  GitHubContributions,
  GitHubRepo,
} from '../lib/github';
import {
  Github, Star, GitFork, Users, BookOpen, ExternalLink, Loader2, MapPin, Building2, Link2,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';

interface GitHubProfilePanelProps {
  username: string;
}

const LEVEL_CLASS = [
  'bg-border/60',
  'bg-brand-500/25',
  'bg-brand-500/50',
  'bg-brand-500/75',
  'bg-brand-500',
];

const ContributionHeatmap: React.FC<{ data: GitHubContributions }> = ({ data }) => {
  const cells = useMemo(() => {
    const list = [...data.contributions].sort((a, b) => a.date.localeCompare(b.date));
    const first = list[0];
    const pad = first ? new Date(`${first.date}T00:00:00`).getDay() : 0;
    return [...Array.from({ length: pad }, () => null), ...list];
  }, [data.contributions]);

  return (
    <div>
      <div className="flex items-center justify-between mb-2">
        <p className="text-xs font-bold text-text-muted uppercase tracking-wider">
          {data.total} contribution{data.total === 1 ? '' : 's'} in the last year
        </p>
      </div>
      <div className="overflow-x-auto pb-1">
        <div className="grid grid-flow-col grid-rows-7 gap-[3px] w-max">
          {cells.map((cell, i) =>
            cell ? (
              <div
                key={cell.date}
                title={`${cell.count} contribution${cell.count === 1 ? '' : 's'} on ${cell.date}`}
                className={`w-2.5 h-2.5 rounded-[3px] ${LEVEL_CLASS[Math.min(4, Math.max(0, cell.level))]}`}
              />
            ) : (
              <div key={`pad-${i}`} className="w-2.5 h-2.5" />
            )
          )}
        </div>
      </div>
      <div className="flex items-center gap-1.5 justify-end mt-1.5 text-[10px] text-text-muted">
        <span>Less</span>
        {LEVEL_CLASS.map((cls, i) => (
          <span key={i} className={`w-2.5 h-2.5 rounded-[3px] ${cls}`} />
        ))}
        <span>More</span>
      </div>
    </div>
  );
};

const RepoCard: React.FC<{ repo: GitHubRepo }> = ({ repo }) => (
  <a
    href={repo.html_url}
    target="_blank"
    rel="noopener noreferrer"
    className="block bg-card border border-border/70 rounded-2xl p-3.5 hover:border-brand-500/50 hover:bg-card/60 transition-colors"
  >
    <div className="flex items-center justify-between gap-2 mb-1.5">
      <p className="text-sm font-bold text-brand-500 truncate flex items-center gap-1.5">
        <BookOpen size={13} className="shrink-0" />
        {repo.name}
      </p>
      <span className="text-[10px] font-bold text-text-muted uppercase border border-border rounded-full px-2 py-0.5 shrink-0">
        {repo.fork ? 'Fork' : 'Public'}
      </span>
    </div>
    <p className="text-xs text-text-secondary line-clamp-2 min-h-[2rem]">
      {repo.description || 'No description.'}
    </p>
    <div className="flex items-center gap-3 mt-2.5 text-[11px] text-text-muted font-medium">
      {repo.language && (
        <span className="flex items-center gap-1 text-text-secondary">
          <span className="w-2 h-2 rounded-full bg-brand-500" />
          {repo.language}
        </span>
      )}
      <span className="flex items-center gap-1">
        <Star size={11} /> {repo.stargazers_count}
      </span>
      <span className="flex items-center gap-1">
        <GitFork size={11} /> {repo.forks_count}
      </span>
    </div>
  </a>
);

/** Full GitHub section for a profile: user details, stats, languages, public repos, contributions. */
export const GitHubProfilePanel: React.FC<GitHubProfilePanelProps> = ({ username }) => {
  const { githubToken } = useAuth();
  const [data, setData] = useState<GitHubPublicData | null>(null);
  const [contributions, setContributions] = useState<GitHubContributions | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setData(null);
    setContributions(null);

    (async () => {
      const [publicData, contrib] = await Promise.all([
        fetchGitHubPublicData(username, githubToken),
        fetchGitHubContributions(username),
      ]);
      if (cancelled) return;
      setData(publicData);
      setContributions(contrib);
      setLoading(false);
    })();

    return () => { cancelled = true; };
  }, [username, githubToken]);

  if (loading) {
    return (
      <div className="flex items-center gap-2 text-sm text-text-muted py-4">
        <Loader2 className="animate-spin" size={16} />
        Loading GitHub data...
      </div>
    );
  }

  const profileUrl = data?.user.html_url || `https://github.com/${username}`;

  if (!data) {
    return (
      <div className="space-y-3">
        <p className="text-sm text-text-muted">Could not load GitHub data right now.</p>
        <a
          href={profileUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 text-xs font-bold text-brand-500 hover:underline"
        >
          <Github size={14} /> github.com/{username}
          <ExternalLink size={12} />
        </a>
      </div>
    );
  }

  const user = data.user;
  const repos = data.repos
    .filter(r => !r.fork)
    .sort((a, b) => (b.stargazers_count - a.stargazers_count) || b.updated_at.localeCompare(a.updated_at));
  const visibleRepos = (repos.length ? repos : data.repos).slice(0, 6);

  return (
    <div className="space-y-5">
      {/* GitHub identity */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
        <img
          src={user.avatar_url}
          alt={user.login}
          className="w-14 h-14 rounded-full border-2 border-border shrink-0 object-cover"
        />
        <div className="min-w-0 flex-1">
          <p className="text-base font-bold text-text-primary truncate">{user.name || user.login}</p>
          <p className="text-xs text-text-muted">@{user.login}</p>
          {user.bio && <p className="text-xs text-text-secondary mt-1">{user.bio}</p>}
          <div className="flex flex-wrap gap-x-3 gap-y-1 mt-1.5 text-[11px] text-text-muted">
            {user.company && (
              <span className="flex items-center gap-1"><Building2 size={11} /> {user.company}</span>
            )}
            {user.location && (
              <span className="flex items-center gap-1"><MapPin size={11} /> {user.location}</span>
            )}
            {user.blog && (
              <a
                href={user.blog.startsWith('http') ? user.blog : `https://${user.blog}`}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-1 text-brand-500 hover:underline"
              >
                <Link2 size={11} /> {user.blog.replace(/^https?:\/\//, '')}
              </a>
            )}
          </div>
        </div>
        <a
          href={profileUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center justify-center gap-1.5 text-xs font-bold text-white bg-[#24292e] hover:bg-[#1b1f23] px-4 py-2 rounded-full transition-colors shrink-0"
        >
          <Github size={14} /> View GitHub profile <ExternalLink size={11} />
        </a>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
        <div className="bg-card border border-border/60 rounded-2xl p-3">
          <p className="text-lg font-bold text-text-primary">{user.public_repos}</p>
          <p className="text-[10px] text-text-muted uppercase font-bold">Public repos</p>
        </div>
        <div className="bg-card border border-border/60 rounded-2xl p-3">
          <p className="text-lg font-bold text-text-primary">{contributions ? contributions.total : '—'}</p>
          <p className="text-[10px] text-text-muted uppercase font-bold">Contributions</p>
        </div>
        <div className="bg-card border border-border/60 rounded-2xl p-3">
          <p className="text-lg font-bold text-text-primary flex items-center justify-center gap-1">
            <Users size={13} className="text-text-muted" /> {user.followers}
          </p>
          <p className="text-[10px] text-text-muted uppercase font-bold">Followers</p>
        </div>
        <div className="bg-card border border-border/60 rounded-2xl p-3">
          <p className="text-lg font-bold text-text-primary">{user.following}</p>
          <p className="text-[10px] text-text-muted uppercase font-bold">Following</p>
        </div>
      </div>

      {/* Top languages */}
      {data.languages.length > 0 && (
        <div>
          <p className="text-xs font-bold text-text-muted uppercase tracking-wider mb-2">Tech stack</p>
          <div className="flex flex-wrap gap-2">
            {data.languages.map(([lang, count]) => (
              <span
                key={lang}
                className="px-2.5 py-1 bg-brand-500/10 border border-brand-500/20 text-brand-500 rounded-full text-xs font-semibold"
              >
                {lang} <span className="text-text-muted">({count})</span>
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Contributions */}
      {contributions && contributions.contributions.length > 0 && (
        <ContributionHeatmap data={contributions} />
      )}

      {/* Public repositories */}
      {visibleRepos.length > 0 && (
        <div>
          <div className="flex items-center justify-between mb-2">
            <p className="text-xs font-bold text-text-muted uppercase tracking-wider">Popular repositories</p>
            <a
              href={`${profileUrl}?tab=repositories`}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[11px] font-semibold text-brand-500 hover:underline"
            >
              See all repos
            </a>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {visibleRepos.map(repo => (
              <RepoCard key={repo.id} repo={repo} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
