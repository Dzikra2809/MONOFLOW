import React from 'react';
import { Heart, ListEnd, Pause, Play } from 'lucide-react';
import { api } from '../api/client';
import type { PlaylistSummary, Track } from '../types/music';
import { formatTime } from '../utils/format';
import { ArtworkImage } from './ArtworkImage';
import { PlaylistDropdown } from './PlaylistMenu';

interface TrackCardProps {
  track: Track;
  isActive: boolean;
  isPlaying: boolean;
  isLiked: boolean;
  playlists: PlaylistSummary[];
  onPlay: (track: Track) => void;
  onTogglePlay: () => void;
  onAddToQueue: (track: Track) => void;
  onToggleLike: (track: Track) => void;
  onAddToPlaylist: (playlistId: number, track: Track) => Promise<void>;
  onCreatePlaylistClick: () => void;
}

export const TrackCard: React.FC<TrackCardProps> = ({
  track,
  isActive,
  isPlaying,
  isLiked,
  playlists,
  onPlay,
  onTogglePlay,
  onAddToQueue,
  onToggleLike,
  onAddToPlaylist,
  onCreatePlaylistClick,
}) => {
  const handlePrimaryClick = () => {
    if (isActive) {
      onTogglePlay();
    } else {
      onPlay(track);
    }
  };

  return (
    <div
      onClick={handlePrimaryClick}
      onMouseEnter={() => api.prewarmStream(track.videoId, track.title, track.artist)}
      onTouchStart={() => api.prewarmStream(track.videoId, track.title, track.artist)}
      className={`group relative flex flex-col rounded-[22px] p-3 transition-[transform,background-color,border-color] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer border shadow-[0_14px_30px_rgba(0,0,0,0.45)] hover:-translate-y-1.5 ${
        isActive
          ? 'bg-[#1e1e26]/90 border-white/[0.22]'
          : 'bg-gradient-to-b from-[#17171d]/88 to-[#111115]/92 border-white/[0.08] hover:from-[#202028]/92 hover:to-[#16161c]/95 hover:border-white/[0.18]'
      }`}
    >
      <div className="relative aspect-square w-full overflow-hidden rounded-2xl bg-zinc-900 mb-3">
        <ArtworkImage
          src={track.thumbnail}
          videoId={track.videoId}
          alt={track.title}
          className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
        />

        <div
          className={`absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-transparent transition-opacity duration-200 ${
            isActive ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
          }`}
        />

        {isActive && isPlaying && (
          <div className="absolute top-2.5 left-2.5 flex items-end gap-[3px] rounded-full bg-black/65 backdrop-blur-md px-2 py-1.5 border border-white/10">
            <span className="h-3 w-[3px] rounded-full bg-white eq-bar-1" />
            <span className="h-3 w-[3px] rounded-full bg-white eq-bar-2" />
            <span className="h-3 w-[3px] rounded-full bg-white eq-bar-3" />
          </div>
        )}

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            handlePrimaryClick();
          }}
          className={`absolute bottom-2.5 right-2.5 flex h-10 w-10 items-center justify-center rounded-full bg-[#FAFAFA] text-[#09090B] shadow-xl transition-all duration-200 hover:scale-105 cursor-pointer ${
            isActive
              ? 'opacity-100 translate-y-0'
              : 'opacity-0 translate-y-2 group-hover:opacity-100 group-hover:translate-y-0'
          }`}
        >
          {isActive && isPlaying ? (
            <Pause className="h-4 w-4 fill-current" />
          ) : (
            <Play className="h-4 w-4 fill-current ml-0.5" />
          )}
        </button>
      </div>

      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-semibold text-[#FAFAFA] leading-snug">
          {track.title}
        </div>
        <div className="truncate text-xs text-[#A1A1AA] mt-0.5">{track.artist}</div>
      </div>

      <div
        className="mt-2.5 flex items-center justify-between pt-2 border-t border-white/[0.05]"
        onClick={(e) => e.stopPropagation()}
      >
        <span className="font-mono-tabular text-[11px] text-[#A1A1AA] truncate pr-1">
          {track.duration > 0 ? formatTime(track.duration) : track.views || 'Stream'}
        </span>
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            title={isLiked ? 'Remove from Liked Songs' : 'Like song'}
            onClick={() => onToggleLike(track)}
            className={`inline-flex h-7 w-7 items-center justify-center rounded-lg transition cursor-pointer ${
              isLiked
                ? 'text-rose-400 hover:bg-white/[0.08]'
                : 'text-[#A1A1AA] hover:text-white hover:bg-white/[0.08]'
            }`}
          >
            <Heart className={`h-3.5 w-3.5 ${isLiked ? 'fill-current' : ''}`} />
          </button>
          <button
            type="button"
            title="Add to Up Next queue"
            onClick={() => onAddToQueue(track)}
            className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-[#A1A1AA] hover:text-white hover:bg-white/[0.08] transition cursor-pointer"
          >
            <ListEnd className="h-3.5 w-3.5" />
          </button>
          <PlaylistDropdown
            track={track}
            playlists={playlists}
            onAddToPlaylist={onAddToPlaylist}
            onCreatePlaylistClick={onCreatePlaylistClick}
            triggerClassName="!h-7 !w-7"
          />
        </div>
      </div>
    </div>
  );
};
