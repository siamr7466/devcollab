const TOKEN_KEY_PREFIX = 'github_token_';

export function getStoredGitHubToken(userId: string): string | null {
  return localStorage.getItem(`${TOKEN_KEY_PREFIX}${userId}`);
}

export function clearStoredGitHubToken(userId: string): void {
  localStorage.removeItem(`${TOKEN_KEY_PREFIX}${userId}`);
}

export function storeGitHubToken(userId: string, token: string): void {
  localStorage.setItem(`${TOKEN_KEY_PREFIX}${userId}`, token);
}

export type GitHubProfileFields = {
  github_username: string;
  full_name?: string | null;
  avatar_url?: string | null;
  bio?: string | null;
};

/**
 * Builds the profile fields to update from GitHub data.
 * Without force, only empty fields are filled. With force, all fields are overwritten.
 */
export function buildGitHubProfileUpdates(
  current: { full_name?: string | null; avatar_url?: string | null; bio?: string | null } | null,
  ghUser: { login: string; name: string | null; avatar_url: string | null; bio: string | null },
  force = false,
): GitHubProfileFields {
  const updates: GitHubProfileFields = { github_username: ghUser.login };
  if (force || !current?.full_name) updates.full_name = ghUser.name ?? current?.full_name ?? null;
  if (force || !current?.avatar_url) updates.avatar_url = ghUser.avatar_url ?? current?.avatar_url ?? null;
  if (force || !current?.bio) updates.bio = ghUser.bio ?? current?.bio ?? null;
  return updates;
}

/**
 * Makes a GitHub API request. Returns the parsed JSON on success.
 * On 401/403 (expired/invalid token), clears the stored token and returns null.
 */
export async function githubFetch<T = any>(
  url: string,
  token: string | null,
  userId?: string,
): Promise<T | null> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  try {
    const res = await fetch(url, { headers });

    if (res.status === 401 || res.status === 403) {
      // Token expired or invalid — clear it
      if (userId) {
        clearStoredGitHubToken(userId);
        window.dispatchEvent(new CustomEvent('github-token-expired', { detail: { userId } }));
      }
      console.warn('GitHub token expired or invalid. Please reconnect.');
      return null;
    }

    if (!res.ok) {
      console.error(`GitHub API error: ${res.status} ${res.statusText}`);
      return null;
    }

    return (await res.json()) as T;
  } catch (err) {
    console.error('GitHub fetch failed:', err);
    return null;
  }
}

/**
 * Creates a GitHub repository. Returns the repo URL on success, null on failure.
 */
export async function createGitHubRepo(
  token: string,
  name: string,
  description: string,
  userId?: string,
): Promise<string | null> {
  const slug = name.toLowerCase().replace(/[^a-z0-9-]/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');

  try {
    const res = await fetch('https://api.github.com/user/repos', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        Accept: 'application/vnd.github+json',
      },
      body: JSON.stringify({
        name: slug,
        description: description || '',
        private: false,
        auto_init: true,
      }),
    });

    if (res.status === 401 || res.status === 403) {
      if (userId) {
        clearStoredGitHubToken(userId);
        window.dispatchEvent(new CustomEvent('github-token-expired', { detail: { userId } }));
      }
      console.warn('GitHub token expired or invalid. Please reconnect.');
      return null;
    }

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      console.error('GitHub repo creation failed:', err);
      return null;
    }

    const repo = await res.json();
    return repo.html_url as string;
  } catch (err) {
    console.error('GitHub repo creation error:', err);
    return null;
  }
}

export type GitHubRepo = {
  id: number;
  name: string;
  full_name: string;
  html_url: string;
  description: string | null;
  language: string | null;
  stargazers_count: number;
  forks_count: number;
  fork: boolean;
  updated_at: string;
};

export type GitHubPublicUser = {
  login: string;
  name: string | null;
  avatar_url: string;
  html_url: string;
  bio: string | null;
  company: string | null;
  location: string | null;
  blog: string | null;
  public_repos: number;
  followers: number;
  following: number;
  created_at: string;
};

export type GitHubPublicData = {
  user: GitHubPublicUser;
  repos: GitHubRepo[];
  languages: [string, number][];
};

export type GitHubContribution = { date: string; count: number; level: number };
export type GitHubContributions = { total: number; contributions: GitHubContribution[] };

const publicCache = new Map<string, { at: number; data: GitHubPublicData }>();
const contributionCache = new Map<string, { at: number; data: GitHubContributions }>();
const CACHE_MS = 5 * 60 * 1000;

/**
 * Fetches public GitHub profile data for any user.
 * The viewer's GitHub token is used when present, so requests do not hit the low
 * unauthenticated rate limit (60 per hour per IP).
 */
export async function fetchGitHubPublicData(username: string, token?: string | null): Promise<GitHubPublicData | null> {
  const key = username.toLowerCase();
  const hit = publicCache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.data;
  try {
    const get = async (url: string): Promise<Response> => {
      const headers: Record<string, string> = { Accept: 'application/vnd.github+json' };
      if (token) headers.Authorization = `Bearer ${token}`;
      const res = await fetch(url, { headers });
      // On an invalid token or a token rate limit, try again without a token.
      if (token && (res.status === 401 || res.status === 403)) {
        return fetch(url, { headers: { Accept: 'application/vnd.github+json' } });
      }
      return res;
    };
    const userRes = await get(`https://api.github.com/users/${encodeURIComponent(username)}`);
    if (!userRes.ok) return null;
    const user = (await userRes.json()) as GitHubPublicUser;
    const reposRes = await get(`https://api.github.com/users/${encodeURIComponent(username)}/repos?per_page=100&sort=updated`);
    const repos: GitHubRepo[] = reposRes.ok ? await reposRes.json() : [];
    const own = repos.filter(r => !r.fork);
    const langCount: Record<string, number> = {};
    (own.length ? own : repos).forEach(r => {
      if (r.language) langCount[r.language] = (langCount[r.language] || 0) + 1;
    });
    const languages = Object.entries(langCount)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8) as [string, number][];
    const data: GitHubPublicData = { user, repos, languages };
    publicCache.set(key, { at: Date.now(), data });
    return data;
  } catch (err) {
    console.error('GitHub public data fetch failed:', err);
    return null;
  }
}

/** Fetches the public contribution calendar for the last year. */
export async function fetchGitHubContributions(username: string): Promise<GitHubContributions | null> {
  const key = username.toLowerCase();
  const hit = contributionCache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.data;
  try {
    const res = await fetch(`https://github-contributions-api.jogruber.de/v4/${encodeURIComponent(username)}?y=last`);
    if (!res.ok) return null;
    const json = await res.json();
    const contributions = (json.contributions || []) as GitHubContribution[];
    const total = typeof json.total?.lastYear === 'number'
      ? json.total.lastYear
      : contributions.reduce((sum, c) => sum + c.count, 0);
    const data: GitHubContributions = { total, contributions };
    contributionCache.set(key, { at: Date.now(), data });
    return data;
  } catch (err) {
    console.error('GitHub contributions fetch failed:', err);
    return null;
  }
}