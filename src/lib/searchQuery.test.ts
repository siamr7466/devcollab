import { describe, it, expect } from 'vitest';
import { sanitizeSearchTerm, buildProfileSearchFilter } from './searchQuery';

describe('search helpers', () => {
  it('removes characters that break PostgREST filters', () => {
    expect(sanitizeSearchTerm('a,b(c)%"d')).toBe('a b c d');
    expect(sanitizeSearchTerm('  siam_dev  ')).toBe('siam_dev');
    expect(sanitizeSearchTerm('DEV-1234')).toBe('DEV-1234');
  });

  it('returns null for too short queries', () => {
    expect(buildProfileSearchFilter('')).toBeNull();
    expect(buildProfileSearchFilter('a')).toBeNull();
    expect(buildProfileSearchFilter(',,')).toBeNull();
  });

  it('searches username and unique_id', () => {
    const f = buildProfileSearchFilter('siam');
    expect(f).toBe('username.ilike.%siam%,unique_id.ilike.%siam%');
  });

  it('strips the DEV- prefix for the id search', () => {
    const f = buildProfileSearchFilter('DEV-BD5C582F');
    expect(f).toContain('unique_id.ilike.%BD5C582F%');
  });

  it('never lets a comma from input split the filter', () => {
    const f = buildProfileSearchFilter('bob,admin')!;
    // Only the commas added by our join should be present (2 parts -> 1 comma).
    expect(f.split(',').length).toBe(2);
  });
});
