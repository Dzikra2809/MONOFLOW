import React, { useEffect, useRef, useState } from 'react';
import { Loader2, LogIn, Menu, PanelRight, Play, Search, User, X } from 'lucide-react';
import type { AuthStatus, Track } from '../types/music';
import { ArtworkImage } from './ArtworkImage';

interface TopHeaderProps {
  searchQuery: string;
  onSearchChange: (val: string) => void;
  searchInputRef: React.RefObject<HTMLInputElement | null>;
  isSearching: boolean;
  recentSearches: Track[];
  onSelectRecentTrack: (track: Track) => void;
  onRemoveRecentTrack: (videoId: string) => void;
  onClearRecentSearches: () => void;
  onSubmitSearch?: () => void;
  contextOpen: boolean;
  onToggleContextPanel: () => void;
  onOpenMobileSidebar: () => void;
  authStatus: AuthStatus;
  onOpenSignIn: () => void;
  onOpenAccountLibrary: () => void;
}

export const TopHeader: React.FC<TopHeaderProps> = ({
  searchQuery,
  onSearchChange,
  searchInputRef,
  isSearching,
  recentSearches,
  onSelectRecentTrack,
  onRemoveRecentTrack,
  onClearRecentSearches,
  onSubmitSearch,
  contextOpen,
  onToggleContextPanel,
  onOpenMobileSidebar,
  authStatus,
  onOpenSignIn,
  onOpenAccountLibrary,
}) => {
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const searchWrapperRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!dropdownOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (
        searchWrapperRef.current &&
        !searchWrapperRef.current.contains(e.target as Node)
      ) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, [dropdownOpen]);

  const showRecentDropdown = dropdownOpen && searchQuery.trim() === '';

  return (
    <header className="glass-surface sticky top-0 z-30 flex items-center justify-between gap-2.5 rounded-2xl px-3 py-2 shadow-lg">
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <button
          type="button"
          onClick={onOpenMobileSidebar}
          className="lg:hidden inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white/[0.05] border border-white/[0.08] text-[#FAFAFA] hover:bg-white/[0.1] transition"
        >
          <Menu className="h-4 w-4" />
        </button>

        {/* Debounced Search Input + Recent Searches Popover */}
        <div ref={searchWrapperRef} className="relative flex-1 max-w-xl">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#A1A1AA]" />
          <input
            ref={searchInputRef}
            type="text"
            value={searchQuery}
            onFocus={() => setDropdownOpen(true)}
            onChange={(e) => {
              onSearchChange(e.target.value);
              setDropdownOpen(true);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                setDropdownOpen(false);
                e.currentTarget.blur();
              } else if (e.key === 'Enter' && searchQuery.trim() && onSubmitSearch) {
                onSubmitSearch();
              }
            }}
            placeholder="What do you want to play?"
            className="w-full rounded-full bg-white/[0.06] border border-white/[0.1] pl-9 pr-16 py-1.5 text-[13px] text-[#FAFAFA] placeholder-[#A1A1AA]/70 focus:outline-none focus:border-white/35 focus:bg-white/[0.09] transition"
          />
          <div className="absolute right-2.5 top-1/2 flex -translate-y-1/2 items-center gap-1.5">
            {isSearching && <Loader2 className="h-3.5 w-3.5 animate-spin text-[#A1A1AA]" />}
            {searchQuery ? (
              <button
                type="button"
                onClick={() => {
                  onSearchChange('');
                  searchInputRef.current?.focus();
                  setDropdownOpen(true);
                }}
                className="rounded-md p-0.5 text-[#A1A1AA] hover:bg-white/[0.1] hover:text-white transition cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            ) : (
              <kbd className="hidden sm:inline-block font-mono-tabular rounded-md bg-white/[0.06] border border-white/[0.08] px-1.5 py-0.5 text-[10px] text-[#A1A1AA]">
                ⌘K
              </kbd>
            )}
          </div>

          {/* Recent Searches Dropdown */}
          {showRecentDropdown && (
            <div className="absolute left-0 right-0 top-full mt-2 z-50 overflow-hidden rounded-2xl bg-[#141418]/95 backdrop-blur-2xl border border-white/[0.1] shadow-[0_24px_60px_rgba(0,0,0,0.8)]">
              <div className="flex items-center justify-between px-4 pt-3.5 pb-2">
                <span className="text-sm font-bold tracking-tight text-[#FAFAFA]">
                  Recent searches
                </span>
                {recentSearches.length > 0 && (
                  <button
                    type="button"
                    onClick={onClearRecentSearches}
                    className="text-[11px] font-medium text-[#A1A1AA] hover:text-white transition cursor-pointer"
                  >
                    Clear all
                  </button>
                )}
              </div>

              {recentSearches.length === 0 ? (
                <div className="px-4 py-6 text-center text-xs text-[#A1A1AA]">
                  No recent searches yet. Search for any song or artist above.
                </div>
              ) : (
                <div className="max-h-[360px] overflow-y-auto px-2 pb-2.5 space-y-0.5">
                  {recentSearches.map((track) => (
                    <div
                      key={track.videoId}
                      onClick={() => {
                        onSelectRecentTrack(track);
                        setDropdownOpen(false);
                      }}
                      className="group flex items-center gap-3 rounded-xl px-2.5 py-2 hover:bg-white/[0.07] transition cursor-pointer"
                    >
                      <div className="relative h-11 w-11 shrink-0 overflow-hidden rounded-lg bg-zinc-900">
                        <ArtworkImage
                          src={track.thumbnail}
                          videoId={track.videoId}
                          alt={track.title}
                          className="h-full w-full object-cover"
                        />
                        <div className="absolute inset-0 flex items-center justify-center bg-black/50 opacity-0 group-hover:opacity-100 transition">
                          <Play className="h-4 w-4 fill-white text-white ml-0.5" />
                        </div>
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-semibold text-[#FAFAFA]">
                          {track.title}
                        </div>
                        <div className="truncate text-xs text-[#A1A1AA]">
                          Song • {track.artist}
                        </div>
                      </div>

                      <button
                        type="button"
                        title="Remove from recent searches"
                        onClick={(e) => {
                          e.stopPropagation();
                          onRemoveRecentTrack(track.videoId);
                        }}
                        className="opacity-0 group-hover:opacity-100 rounded-full p-1.5 text-[#A1A1AA] hover:text-white hover:bg-white/[0.1] transition cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Right Actions: Context Panel Toggle + User Profile / Sign In Button */}
      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={onToggleContextPanel}
          title={contextOpen ? 'Hide Lyrics & Queue' : 'Show Lyrics & Queue'}
          className={`hidden md:inline-flex h-8 shrink-0 items-center gap-1.5 rounded-xl border px-2.5 text-xs font-medium transition cursor-pointer ${
            contextOpen
              ? 'bg-white/[0.12] border-white/[0.18] text-[#FAFAFA]'
              : 'bg-white/[0.04] border-white/[0.08] text-[#A1A1AA] hover:text-white hover:bg-white/[0.08]'
          }`}
        >
          <PanelRight className="h-3.5 w-3.5" />
          <span className="hidden lg:inline">Lyrics &amp; Queue</span>
        </button>

        {authStatus.authenticated && authStatus.account ? (
          <button
            type="button"
            onClick={onOpenAccountLibrary}
            title={`Signed in as ${authStatus.account.accountName}`}
            className="inline-flex h-8 items-center gap-2 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.12] pl-1 pr-2.5 text-xs font-medium text-[#FAFAFA] transition cursor-pointer"
          >
            <div className="h-6 w-6 overflow-hidden rounded-full bg-zinc-800 flex items-center justify-center shrink-0">
              {authStatus.account.accountPhotoUrl ? (
                <img
                  src={authStatus.account.accountPhotoUrl}
                  alt={authStatus.account.accountName}
                  className="h-full w-full object-cover"
                />
              ) : (
                <User className="h-3.5 w-3.5 text-[#A1A1AA]" />
              )}
            </div>
            <span className="hidden sm:inline max-w-[110px] truncate">
              {authStatus.account.accountName}
            </span>
          </button>
        ) : (
          <button
            type="button"
            onClick={onOpenSignIn}
            className="inline-flex h-8 items-center gap-1.5 rounded-full bg-[#FAFAFA] hover:bg-white/90 px-3.5 text-xs font-semibold text-[#09090B] shadow transition cursor-pointer"
          >
            <LogIn className="h-3.5 w-3.5" />
            <span>Sign in</span>
          </button>
        )}
      </div>
    </header>
  );
};
