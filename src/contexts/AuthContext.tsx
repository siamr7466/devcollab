import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { User } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import { storeGitHubToken, getStoredGitHubToken, clearStoredGitHubToken } from '../lib/github';
import { readOAuthCallbackError, githubErrorMessage } from '../lib/oauthCallback';
import { Profile } from '../types';

interface AuthContextType {
  user: User | null;
  profile: Profile | null;
  loading: boolean;
  signIn: () => Promise<void>;
  signOut: () => Promise<void>;
  connectGitHub: () => Promise<string | null>;
  unlinkGitHub: () => Promise<string | null>;
  githubToken: string | null;
  isGitHubConnected: boolean;
  githubTokenExpired: boolean;
  githubConnectError: string | null;
  clearGitHubConnectError: () => void;
  refreshProfile: () => Promise<void>;
  syncGitHubProfile: (force?: boolean) => Promise<boolean>;
}

type GitHubUser = {
  login: string;
  name: string | null;
  avatar_url: string | null;
  bio: string | null;
};

/** True when the user has a GitHub identity linked in Supabase. */
function hasGitHubIdentity(user: User | null | undefined): boolean {
  return !!user?.identities?.some(identity => identity.provider === 'github');
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [githubToken, setGithubToken] = useState<string | null>(null);
  const [githubTokenExpired, setGithubTokenExpired] = useState(false);
  const [githubConnectError, setGithubConnectError] = useState<string | null>(null);

  const syncedKeyRef = useRef<string | null>(null);

  const fetchProfile = useCallback(async (uid: string) => {
    try {
      const { data, error } = await supabase.from('profiles').select('*').eq('id', uid).single();
      if (error && error.code === 'PGRST116') {
        const { data: newProfile, error: createError } = await supabase.from('profiles').insert([{
          id: uid,
          username: `user_${uid.slice(0, 5)}`,
          unique_id: `DEV-${crypto.randomUUID().replace(/-/g, '').slice(0, 9).toUpperCase()}`
        }]).select().single();
        if (!createError) setProfile(newProfile);
      } else if (data) setProfile(data);
    } catch (err) {
      console.error('Error fetching profile:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  // Store a provider token only when GitHub accepts it. Google tokens must not be stored.
  const storeIfGitHubToken = useCallback(async (uid: string, token: string) => {
    if (getStoredGitHubToken(uid) === token) return;
    try {
      const res = await fetch('https://api.github.com/user', {
        headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json' },
      });
      if (res.ok) {
        storeGitHubToken(uid, token);
        setGithubToken(token);
        setGithubTokenExpired(false);
      }
    } catch (err) {
      console.error('GitHub token check failed:', err);
    }
  }, []);

  useEffect(() => {
    const init = async () => {
      // Show an error from a failed GitHub OAuth return (for example identity_already_exists).
      const callbackError = readOAuthCallbackError();
      if (callbackError) {
        setGithubConnectError(githubErrorMessage(callbackError.errorCode, callbackError.error));
      }

      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.user) {
        setUser(null);
        setLoading(false);
        return;
      }

      // The saved session can be revoked on the server. Check it before the user
      // gets stuck on the GitHub gate with a session that cannot link anything.
      const { error: userError } = await supabase.auth.getUser();
      const errorCode = (userError as { code?: string } | null)?.code;
      if (userError && (errorCode === 'session_not_found' || errorCode === 'session_expired' || errorCode === 'user_not_found' || userError.status === 401)) {
        await supabase.auth.signOut({ scope: 'local' });
        setUser(null);
        setProfile(null);
        setGithubToken(null);
        setLoading(false);
        return;
      }

      setUser(session.user);
      const stored = getStoredGitHubToken(session.user.id);
      if (stored) setGithubToken(stored);
      if (session.provider_token && hasGitHubIdentity(session.user)) {
        storeIfGitHubToken(session.user.id, session.provider_token);
      }
      fetchProfile(session.user.id);
    };
    void init();

    const handleTokenExpired = () => {
      setGithubTokenExpired(true);
      setGithubToken(null);
    };
    window.addEventListener('github-token-expired', handleTokenExpired);

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
      if (session?.user) {
        const stored = getStoredGitHubToken(session.user.id);
        if (stored) setGithubToken(stored);
        if (session.provider_token && hasGitHubIdentity(session.user)) {
          storeIfGitHubToken(session.user.id, session.provider_token);
        }
        fetchProfile(session.user.id);
      } else {
        setProfile(null);
        setGithubToken(null);
        setLoading(false);
      }
    });

    return () => {
      subscription.unsubscribe();
      window.removeEventListener('github-token-expired', handleTokenExpired);
    };
  }, [fetchProfile, storeIfGitHubToken]);

  const signIn = async () => {
    const { error } = await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: window.location.origin } });
    if (error) console.error('Error signing in:', error.message);
  };

  const signOut = async () => {
    await supabase.auth.signOut();
  };

  const clearGitHubConnectError = useCallback(() => setGithubConnectError(null), []);

  const connectGitHub = async (): Promise<string | null> => {
    setGithubConnectError(null);
    const oauthOptions = { scopes: 'repo user', redirectTo: window.location.origin };

    // Read the identities from the server, not from cached state. A stale list can
    // make an unlinked account open a different account with signInWithOAuth.
    let hasGitHubIdentity = !!profile?.github_username;
    try {
      const { data: identityData, error: identityError } = await supabase.auth.getUserIdentities();
      if (!identityError && identityData?.identities) {
        hasGitHubIdentity = hasGitHubIdentity || identityData.identities.some(identity => identity.provider === 'github');
      } else if (user?.identities) {
        hasGitHubIdentity = hasGitHubIdentity || user.identities.some(identity => identity.provider === 'github');
      }
    } catch (err) {
      console.error('GitHub identity check failed:', err);
      if (user?.identities) {
        hasGitHubIdentity = hasGitHubIdentity || user.identities.some(identity => identity.provider === 'github');
      }
    }

    if (hasGitHubIdentity) {
      // This account already has the GitHub identity linked, so a normal GitHub
      // sign-in opens the same account and returns a fresh provider token.
      // linkIdentity cannot do this: it fails with identity_already_exists.
      const { error } = await supabase.auth.signInWithOAuth({ provider: 'github', options: oauthOptions });
      if (error) {
        console.error('GitHub reconnect failed:', error.message);
        const message = githubErrorMessage((error as { code?: string }).code, error.message);
        setGithubConnectError(message);
        return message;
      }
      return null;
    }

    const { error } = await supabase.auth.linkIdentity({ provider: 'github', options: oauthOptions });
    if (error) {
      console.error('GitHub connect failed:', error.message);
      const message = githubErrorMessage((error as { code?: string }).code, error.message);
      setGithubConnectError(message);
      return message;
    }
    return null;
  };

  const unlinkGitHub = async (): Promise<string | null> => {
    if (!user) return 'You are not signed in.';
    setGithubConnectError(null);
    try {
      const { data, error } = await supabase.auth.getUserIdentities();
      if (error) {
        return githubErrorMessage((error as { code?: string }).code, error.message);
      }
      const identities = data?.identities ?? [];
      const githubIdentity = identities.find(identity => identity.provider === 'github');
      if (githubIdentity) {
        if (identities.length < 2) {
          return 'GitHub is your only login method. Sign in with Google before you unlink GitHub.';
        }
        const { error: unlinkError } = await supabase.auth.unlinkIdentity(githubIdentity);
        if (unlinkError) {
          console.error('GitHub unlink failed:', unlinkError.message);
          return githubErrorMessage((unlinkError as { code?: string }).code, unlinkError.message);
        }
      }
      clearStoredGitHubToken(user.id);
      // The auth library keeps the old identity list in the saved session.
      // Refresh it so the next Connect GitHub links the identity again.
      const { data: refreshed } = await supabase.auth.refreshSession();
      if (refreshed.session?.user) setUser(refreshed.session.user);
      const { error: profileError } = await supabase
        .from('profiles')
        .update({ github_username: null })
        .eq('id', user.id);
      if (profileError) {
        console.error('GitHub profile clear failed:', profileError.message);
        return 'GitHub was unlinked, but the profile could not be updated. Please try again.';
      }
      setProfile(prev => (prev ? { ...prev, github_username: null } : prev));
      setGithubToken(null);
      setGithubTokenExpired(false);
      return null;
    } catch (err) {
      console.error('GitHub unlink error:', err);
      return 'Could not unlink GitHub. Please try again.';
    }
  };

  const isGitHubConnected = !!profile?.github_username && !!githubToken && !githubTokenExpired;

  const refreshProfile = useCallback(async () => {
    if (user) await fetchProfile(user.id);
  }, [user, fetchProfile]);

  const syncGitHubProfile = useCallback(async (force = false, tokenOverride?: string | null, uidOverride?: string): Promise<boolean> => {
    const token = tokenOverride ?? githubToken;
    const uid = uidOverride ?? user?.id;
    if (!uid || !token) return false;
    try {
      const { githubFetch, buildGitHubProfileUpdates } = await import('../lib/github');
      const ghUser = await githubFetch<GitHubUser>('https://api.github.com/user', token, uid);
      if (!ghUser?.login) return false;
      const { data: current } = await supabase.from('profiles').select('*').eq('id', uid).single();
      const updates: Partial<Profile> = buildGitHubProfileUpdates(current, ghUser, force);
      const { error } = await supabase.from('profiles').update(updates).eq('id', uid);
      if (!error) {
        setProfile(prev => (prev ? { ...prev, ...updates } : null));
        return true;
      }
      return false;
    } catch (err) {
      console.error('GitHub sync failed:', err);
      return false;
    }
  }, [githubToken, user?.id]);

  // When a GitHub token becomes available, fill empty profile fields from GitHub once.
  useEffect(() => {
    if (!githubToken || !profile?.id || githubTokenExpired) return;
    const key = `${profile.id}:${githubToken.slice(-8)}`;
    if (syncedKeyRef.current === key) return;
    syncedKeyRef.current = key;
    void syncGitHubProfile(false);
  }, [githubToken, profile?.id, githubTokenExpired, syncGitHubProfile]);

  return (
    <AuthContext.Provider value={{ user, profile, loading, signIn, signOut, connectGitHub, unlinkGitHub, githubToken, isGitHubConnected, githubTokenExpired, githubConnectError, clearGitHubConnectError, refreshProfile, syncGitHubProfile }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
};
