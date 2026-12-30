import React, { useState } from 'react';
import { supabase } from '../lib/supabase';
import { Profile } from '../types';
import { Search, User as UserIcon, Hash, Calendar, Loader2, Eye, Github } from 'lucide-react';
import { buildProfileSearchFilter } from '../lib/searchQuery';
import { UserAvatar } from './UserAvatar';

interface SearchDevelopersProps {
  onViewProfile?: (profile: Profile) => void;
}

export const SearchDevelopers: React.FC<SearchDevelopersProps> = ({ onViewProfile }) => {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Profile[]>([]);
  const [hasSearched, setHasSearched] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();

    const filter = buildProfileSearchFilter(query);
    if (!filter) {
      setError('Enter at least 2 letters or numbers. Special characters are ignored.');
      setResults([]);
      setHasSearched(false);
      return;
    }

    setLoading(true);
    setError('');
    setResults([]);
    setHasSearched(true);

    const { data, error: err } = await supabase
      .from('profiles')
      .select('*')
      .or(filter)
      .order('username', { ascending: true })
      .limit(20);

    if (err) {
      setError('Search failed. Check your connection and try again.');
      console.error('Profile search failed:', err);
    } else {
      const list = (data || []) as Profile[];
      setResults(list);
      if (list.length === 0) {
        setError('Developer not found. Check the ID or username.');
      }
    }
    setLoading(false);
  };

  return (
    <div className="flex-1 overflow-y-auto bg-background p-4 md:p-6">
      <div className="max-w-2xl mx-auto">
        <div className="mb-8 text-center">
          <h1 className="text-3xl font-black text-text-primary tracking-tight mb-2">Developer Discovery</h1>
          <p className="text-text-secondary text-sm">Find developers by their unique ID or handle</p>
        </div>

        <form onSubmit={handleSearch} className="relative mb-10">
          <input 
            type="text" 
            placeholder="Enter unique ID (e.g. BD5C582F) or username..." 
            className="w-full pl-5 pr-14 py-3.5 bg-card border border-border rounded-full text-base text-text-primary placeholder:text-text-muted focus:outline-none focus:border-brand-500/60 transition-all"
            value={query}
            onChange={e => setQuery(e.target.value)}
          />
          <button 
            type="submit"
            className="absolute right-1.5 top-1/2 -translate-y-1/2 w-10 h-10 bg-brand-600 text-white rounded-full hover:bg-brand-500 transition-colors flex items-center justify-center shadow-lg shadow-brand-600/25"
            aria-label="Search developers"
          >
            {loading ? <Loader2 className="animate-spin text-white" size={18} /> : <Search size={18} />}
          </button>
        </form>

        {error && (
          <div className="bg-red-500/10 border border-red-500/20 text-red-500 p-4 rounded-xl text-center font-medium animate-in">
            {error}
          </div>
        )}

        {hasSearched && !loading && results.length > 0 && (
          <p className="text-xs text-text-muted mb-3 font-medium">
            {results.length} {results.length === 1 ? 'result' : 'results'}
          </p>
        )}

        <div className="space-y-6">
          {results.map(result => (
            <div key={result.id} className="bg-card/80 border border-border/70 rounded-3xl overflow-hidden animate-in">
              <div className="h-28 bg-gradient-to-r from-brand-600 to-brand-700 p-7 flex items-end justify-between">
                <div className="w-24 h-24 rounded-2xl border-4 border-card bg-surface overflow-hidden -mb-16 shadow-lg">
                  {result.avatar_url ? (
                    <UserAvatar src={result.avatar_url} name={result.full_name || result.username} className="w-full h-full" />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-text-muted">
                      <UserIcon size={40} />
                    </div>
                  )}
                </div>
                <div className="text-white text-right pb-2">
                  <span className="px-3 py-1 bg-white/20 backdrop-blur-sm rounded-full text-[10px] font-bold tracking-widest uppercase">
                    Developer
                  </span>
                </div>
              </div>

              <div className="pt-20 px-8 pb-8">
                <div className="flex justify-between items-start mb-6">
                  <div>
                    <h2 className="text-2xl font-bold text-text-primary">{result.full_name || result.username}</h2>
                    <p className="text-brand-500 font-mono font-bold">@{result.username}</p>
                  </div>
                  <div className="px-4 py-2 bg-surface rounded-xl text-center border border-border">
                    <p className="text-[10px] font-bold text-text-muted uppercase tracking-wider">Unique ID</p>
                    <p className="font-mono font-bold text-text-primary">{result.unique_id}</p>
                  </div>
                </div>

                <p className="text-text-secondary mb-4 leading-relaxed">
                  {result.bio || "No biography provided. This developer is busy building the future."}
                </p>

                {(result.expertise?.length ?? 0) > 0 && (
                  <div className="flex flex-wrap gap-2 mb-6">
                    {result.expertise!.map(tag => (
                      <span
                        key={tag}
                        className="inline-flex items-center bg-brand-500/10 text-brand-500 text-xs font-semibold px-2.5 py-1 rounded-full border border-brand-500/20"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                )}

                {result.github_username && (
                  <a
                    href={`https://github.com/${result.github_username}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-brand-500 hover:underline mb-6"
                  >
                    <Github size={14} /> github.com/{result.github_username}
                  </a>
                )}

                <div className="grid grid-cols-2 gap-4 border-t border-border pt-6">
                  <div className="flex items-center gap-3 text-text-secondary">
                    <div className="p-2 bg-surface border border-border rounded-lg"><Hash size={16} /></div>
                    <div className="text-xs">
                      <p className="font-bold text-text-muted uppercase">Handle</p>
                      <p className="text-text-primary font-semibold">@{result.username}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3 text-text-secondary">
                    <div className="p-2 bg-surface border border-border rounded-lg"><Calendar size={16} /></div>
                    <div className="text-xs">
                      <p className="font-bold text-text-muted uppercase">Joined</p>
                      <p className="text-text-primary font-semibold">{new Date(result.created_at).toLocaleDateString()}</p>
                    </div>
                  </div>
                </div>

                {onViewProfile && (
                  <button
                    onClick={() => onViewProfile(result)}
                    className="mt-5 w-full flex items-center justify-center gap-2 bg-brand-600 hover:bg-brand-500 text-white text-sm font-semibold py-2.5 rounded-full transition-colors shadow-lg shadow-brand-600/20"
                  >
                    <Eye size={15} /> View full profile
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
