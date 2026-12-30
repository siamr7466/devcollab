/**
 * Search helpers.
 * User input is used inside a PostgREST `or=(...)` filter, so special
 * characters must be removed before we build the pattern.
 */
export function sanitizeSearchTerm(raw: string): string {
  // Keep letters, numbers, dash, underscore, dot and space. Drop everything else
  // (commas, brackets, percent, quotes, backslashes) that would break the filter.
  return raw.trim().replace(/[^a-zA-Z0-9_.\-\s]/g, ' ').replace(/\s+/g, ' ').trim();
}

/**
 * Builds the PostgREST or-filter for username and unique_id.
 * Returns null when the cleaned query is too short to search.
 */
export function buildProfileSearchFilter(raw: string): string | null {
  const term = sanitizeSearchTerm(raw);
  if (term.length < 2) return null;
  // Strip the displayed prefix "DEV-" if the user typed it, because the DB stores only the id part.
  const idTerm = term.toUpperCase().startsWith('DEV-') ? term.slice(4).trim() : term;
  const parts = [
    `username.ilike.%${term}%`,
    `unique_id.ilike.%${term}%`,
  ];
  if (idTerm && idTerm !== term) {
    parts.push(`unique_id.ilike.%${idTerm}%`);
  }
  return parts.join(',');
}
