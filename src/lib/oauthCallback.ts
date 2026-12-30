// Older builds saved the error in sessionStorage, which made it come back on
// every reload. Remove that key and keep the error in memory only.
const OLD_KEY = 'devcollab_oauth_error';

let pendingError: OAuthCallbackError | null = null;

function paramsFromUrl(): URLSearchParams {
  const hash = window.location.hash.startsWith('#') ? window.location.hash.slice(1) : '';
  const out = new URLSearchParams(hash);
  const search = new URLSearchParams(window.location.search);
  search.forEach((value, key) => {
    if (!out.has(key)) out.set(key, value);
  });
  return out;
}

/**
 * Runs before Supabase reads the callback URL, so the OAuth error is kept after
 * the URL is cleaned. Only error parameters are removed from the address bar.
 */
export function captureOAuthCallbackError(): void {
  const params = paramsFromUrl();
  const errorCode = params.get('error_code');
  const error = params.get('error_description') || params.get('error');
  if (!errorCode && !error) return;

  // Keep the error in memory for this page load only. A reload clears it.
  pendingError = { errorCode, error };
  sessionStorage.removeItem(OLD_KEY);

  const url = new URL(window.location.href);
  const hashParams = new URLSearchParams(window.location.hash.slice(1));
  for (const key of ['error', 'error_code', 'error_description']) {
    url.searchParams.delete(key);
    hashParams.delete(key);
  }
  const cleanHash = hashParams.toString();
  window.history.replaceState(null, '', url.pathname + url.search + (cleanHash ? `#${cleanHash}` : ''));
}

export type OAuthCallbackError = { errorCode: string | null; error: string | null };

export function readOAuthCallbackError(): OAuthCallbackError | null {
  const error = pendingError;
  pendingError = null;
  return error;
}

/** Turns a Supabase auth error code into a message that a user can understand. */
export function githubErrorMessage(errorCode: string | null | undefined, error: string | null | undefined): string {
  if (errorCode === 'identity_already_exists') {
    return 'This GitHub account is already linked to another DevCollab account. Sign in with that account, or use a different GitHub account.';
  }
  if (errorCode === 'session_not_found' || errorCode === 'session_expired' || errorCode === 'refresh_token_not_found') {
    return 'Your login session expired. Sign in again to continue.';
  }
  if (errorCode === 'manual_linking_disabled') {
    return 'GitHub linking is turned off in Supabase. Enable manual linking and try again.';
  }
  if (error) return error;
  return 'Could not connect GitHub. Please try again.';
}
