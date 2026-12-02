import React, { useEffect, useRef, useState } from 'react';
import { Check, ListPlus, Plus } from 'lucide-react';
import type { PlaylistSummary, Track } from '../types/music';

interface PlaylistDropdownProps {
  track: Track;
  playlists: PlaylistSummary[];
  onAddToPlaylist: (playlistId: number, track: Track) => Promise<void>;
  onCreatePlaylistClick: () => void;
  align?: 'left' | 'right';
  direction?: 'up' | 'down';
  triggerClassName?: string;
  iconOnly?: boolean;
}

export const PlaylistDropdown: React.FC<PlaylistDropdownProps> = ({
  track,
  playlists,
  onAddToPlaylist,
  onCreatePlaylistClick,
  align = 'right',
  direction = 'down',
  triggerClassName = '',
  iconOnly = true,
}) => {
  const [open, setOpen] = useState(false);
  const [addedId, setAddedId] = useState<number | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [open]);

  const handleSelect = async (playlistId: number) => {
    await onAddToPlaylist(playlistId, track);
    setAddedId(playlistId);
    setTimeout(() => {
      setAddedId(null);
      setOpen(false);
    }, 650);
  };

  return (
    <div ref={containerRef} className="relative inline-flex" onClick={(e) => e.stopPropagation()}>
      <button
        type="button"
        title="Add to playlist"
        onClick={() => setOpen((prev) => !prev)}
        className={`inline-flex items-center justify-center rounded-lg text-[#A1A1AA] hover:text-white hover:bg-white/[0.08] transition cursor-pointer ${
          iconOnly ? 'h-8 w-8' : 'px-2.5 py-1.5 gap-1.5 text-xs font-medium'
        } ${triggerClassName}`}
      >
        <ListPlus className="h-4 w-4" />
        {!iconOnly && <span>Add to Playlist</span>}
      </button>

      {open && (
        <div
          className={`glass-elevated absolute z-50 w-56 rounded-xl p-1.5 shadow-2xl ${
            align === 'right' ? 'right-0' : 'left-0'
          } ${direction === 'up' ? 'bottom-full mb-2' : 'top-full mt-2'}`}
        >
          <div className="px-2.5 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#A1A1AA]">
            Add to playlist
          </div>

          <div className="max-h-48 overflow-y-auto space-y-0.5">
            {playlists.length === 0 ? (
              <div className="px-2.5 py-2 text-xs text-[#A1A1AA]/70">
                No playlists yet
              </div>
            ) : (
              playlists.map((pl) => (
                <button
                  key={pl.id}
                  type="button"
                  onClick={() => handleSelect(pl.id)}
                  className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs text-[#FAFAFA] hover:bg-white/[0.08] transition cursor-pointer"
                >
                  <span className="truncate pr-2">{pl.name}</span>
                  {addedId === pl.id ? (
                    <Check className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                  ) : (
                    <span className="font-mono-tabular text-[10px] text-[#A1A1AA]">
                      {pl.trackCount}
                    </span>
                  )}
                </button>
              ))
            )}
          </div>

          <div className="my-1 border-t border-white/[0.08]" />
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              onCreatePlaylistClick();
            }}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium text-[#FAFAFA] hover:bg-white/[0.08] transition cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>New Playlist</span>
          </button>
        </div>
      )}
    </div>
  );
};
