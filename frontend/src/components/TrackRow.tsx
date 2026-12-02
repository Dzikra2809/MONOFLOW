import React from 'react';
import { ArrowDown, ArrowUp, Heart, ListEnd, Pause, Play, Trash2 } from 'lucide-react';
import { api } from '../api/client';
import type { PlaylistSummary, Track } from '../types/music';
import { formatRelativeTime, formatTime } from '../utils/format';
import { ArtworkImage } from './ArtworkImage';
import { PlaylistDropdown } from './PlaylistMenu';

interface TrackRowProps {
  track: Track;
  index: number;
  isActive: boolean;
  isPlaying: boolean;
  isLiked: boolean;
  playlists: PlaylistSummary[];
  showPlayedAt?: boolean;
  onPlay: (track: Track) => void;
  onTogglePlay: () => void;
  onAddToQueue: (track: Track) => void;
  onToggleLike: (track: Track) => void;
  onAddToPlaylist: (playlistId: number, track: Track) => Promise<void>;
  onCreatePlaylistClick: () => void;
  onRemoveFromPlaylist?: () => void;
  onMoveUp?: () => void;
  onMoveDown?: () => void;
}

export const TrackRow: React.FC<TrackRowProps> = ({
  track,
  index,
  isActive,
  isPlaying,
  isLiked,
  playlists,
  showPlayedAt = false,
  onPlay,
  onTogglePlay,
  onAddToQueue,
  onToggleLike,
  onAddToPlaylist,
  onCreatePlaylistClick,
  onRemoveFromPlaylist,
  onMoveUp,
  onMoveDown,
}) => {
  const handleRowClick = () => {
    if (isActive) {
      onTogglePlay();
    } else {
      onPlay(track);
    }
  };

  return (
    <div
      onClick={handleRowClick}
      onMouseEnter={() => api.prewarmStream(track.videoId, track.title, track.artist)}
      onTouchStart={() => api.prewarmStream(track.videoId, track.title, track.artist)}
      className={`group flex items-center gap-2 sm:gap-3 rounded-xl px-2 sm:px-3 py-2 sm:py-2.5 transition-all cursor-pointer border ${
        isActive
          ? 'bg-white/[0.08] border-white/[0.14]'
          : 'border-transparent hover:bg-white/[0.04] hover:border-white/[0.06]'
      }`}
    >
      {/* Index / Play state */}
      <div className="hidden sm:flex w-7 shrink-0 items-center justify-center">
        {isActive && isPlaying ? (
          <div className="flex items-end gap-[2.5px] h-3.5">
            <span className="h-3 w-[2.5px] rounded-full bg-white eq-bar-1" />
            <span className="h-3 w-[2.5px] rounded-full bg-white eq-bar-2" />
            <span className="h-3 w-[2.5px] rounded-full bg-white eq-bar-3" />
          </div>
        ) : (
          <>
            <span
              className={`font-mono-tabular text-xs group-hover:hidden ${
                isActive ? 'text-white font-semibold' : 'text-[#A1A1AA]'
              }`}
            >
              {String(index + 1).padStart(2, '0')}
            </span>
            <span className="hidden group-hover:flex text-white">
              {isActive && isPlaying ? (
                <Pause className="h-3.5 w-3.5 fill-current" />
              ) : (
                <Play className="h-3.5 w-3.5 fill-current" />
              )}
            </span>
          </>
        )}
      </div>

      {/* Artwork */}
      <div className="h-10 w-10 shrink-0 overflow-hidden rounded-lg bg-zinc-900 border border-white/[0.08]">
        <ArtworkImage
          src={track.thumbnail}
          videoId={track.videoId}
          alt={track.title}
          className="h-full w-full object-cover"
        />
      </div>

      {/* Title & Artist */}
      <div className="min-w-0 flex-1">
        <div className={`truncate text-sm font-medium ${isActive ? 'text-white' : 'text-[#FAFAFA]'}`}>
          {track.title}
        </div>
        <div className="truncate text-xs text-[#A1A1AA]">{track.artist}</div>
      </div>

      {/* Album / PlayedAt */}
      <div className="hidden md:block w-44 truncate text-xs text-[#A1A1AA]/80">
        {showPlayedAt
          ? track.playedLabel || formatRelativeTime(track.playedAt)
          : track.album || 'Single'}
      </div>

      {/* Actions */}
      <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
        <button
          type="button"
          title={isLiked ? 'Unlike' : 'Like'}
          onClick={() => onToggleLike(track)}
          className={`inline-flex h-8 w-8 items-center justify-center rounded-lg transition cursor-pointer ${
            isLiked
              ? 'text-rose-400 hover:bg-white/[0.08]'
              : 'text-[#A1A1AA] opacity-70 group-hover:opacity-100 hover:text-white hover:bg-white/[0.08]'
          }`}
        >
          <Heart className={`h-4 w-4 ${isLiked ? 'fill-current' : ''}`} />
        </button>

        <button
          type="button"
          title="Add to queue"
          onClick={() => onAddToQueue(track)}
          className="hidden sm:inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#A1A1AA] opacity-70 group-hover:opacity-100 hover:text-white hover:bg-white/[0.08] transition cursor-pointer"
        >
          <ListEnd className="h-4 w-4" />
        </button>

        <PlaylistDropdown
          track={track}
          playlists={playlists}
          onAddToPlaylist={onAddToPlaylist}
          onCreatePlaylistClick={onCreatePlaylistClick}
        />

        {onMoveUp && (
          <button
            type="button"
            title="Move up"
            onClick={onMoveUp}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#A1A1AA] hover:text-white hover:bg-white/[0.08] transition cursor-pointer"
          >
            <ArrowUp className="h-3.5 w-3.5" />
          </button>
        )}
        {onMoveDown && (
          <button
            type="button"
            title="Move down"
            onClick={onMoveDown}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#A1A1AA] hover:text-white hover:bg-white/[0.08] transition cursor-pointer"
          >
            <ArrowDown className="h-3.5 w-3.5" />
          </button>
        )}
        {onRemoveFromPlaylist && (
          <button
            type="button"
            title="Remove from playlist"
            onClick={onRemoveFromPlaylist}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#A1A1AA] hover:text-rose-400 hover:bg-white/[0.08] transition cursor-pointer"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Duration */}
      <div className="w-12 text-right font-mono-tabular text-xs text-[#A1A1AA]">
        {track.duration > 0 ? formatTime(track.duration) : '--:--'}
      </div>
    </div>
  );
};
