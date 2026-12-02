import React from 'react';
import {
  EyeOff,
  Film,
  Heart,
  Image as ImageIcon,
  ListMusic,
  Loader2,
  Maximize2,
  Mic2,
  Minimize2,
  Moon,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { ContextTab, PlaylistSummary, RepeatMode, Track } from '../types/music';
import { formatTime } from '../utils/format';
import { ArtworkImage } from './ArtworkImage';
import { PlaylistDropdown } from './PlaylistMenu';
import {
  formatSleepCountdown,
  SleepTimerMenu,
  type SleepTimerMode,
} from './SleepTimerMenu';

interface PlayerBarProps {
  currentTrack: Track | null;
  isPlaying: boolean;
  isLoadingStream: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  isMuted: boolean;
  shuffle: boolean;
  repeat: RepeatMode;
  isLiked: boolean;
  playlists: PlaylistSummary[];
  contextOpen: boolean;
  contextTab: ContextTab;
  miniMode: boolean;
  bgMode: 'cover' | 'mv';
  automix: boolean;
  sleepTimer: SleepTimerMode;
  sleepRemainingSeconds: number | null;
  onSetSleepMinutes: (minutes: number) => void;
  onSetSleepEndOfTrack: () => void;
  onExtendSleepMinutes: (minutes: number) => void;
  onCancelSleepTimer: () => void;
  onToggleAutomix: () => void;
  onTogglePlay: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSeek: (time: number) => void;
  onVolumeChange: (val: number) => void;
  onToggleMute: () => void;
  onToggleShuffle: () => void;
  onCycleRepeat: () => void;
  onToggleLike: (track: Track) => void;
  onAddToPlaylist: (playlistId: number, track: Track) => Promise<void>;
  onCreatePlaylistClick: () => void;
  onOpenContextTab: (tab: ContextTab) => void;
  onClickTitle: (track: Track) => void;
  onClickArtwork: (track: Track) => void;
  onToggleMiniMode: () => void;
  onToggleBgMode: () => void;
  onToggleCinemaMode: () => void;
  onExpandMobilePlayer?: () => void;
}

export const PlayerBar: React.FC<PlayerBarProps> = ({
  currentTrack,
  isPlaying,
  isLoadingStream,
  currentTime,
  duration,
  volume,
  isMuted,
  shuffle,
  repeat,
  isLiked,
  playlists,
  contextOpen,
  contextTab,
  miniMode,
  bgMode,
  automix,
  sleepTimer,
  sleepRemainingSeconds,
  onSetSleepMinutes,
  onSetSleepEndOfTrack,
  onExtendSleepMinutes,
  onCancelSleepTimer,
  onToggleAutomix,
  onTogglePlay,
  onPrev,
  onNext,
  onSeek,
  onVolumeChange,
  onToggleMute,
  onToggleShuffle,
  onCycleRepeat,
  onToggleLike,
  onAddToPlaylist,
  onCreatePlaylistClick,
  onOpenContextTab,
  onClickTitle,
  onClickArtwork,
  onToggleMiniMode,
  onToggleBgMode,
  onToggleCinemaMode,
  onExpandMobilePlayer,
}) => {
  const effectiveDuration = duration > 0 ? duration : currentTrack?.duration || 0;
  const progressPct =
    effectiveDuration > 0 ? Math.min(100, (currentTime / effectiveDuration) * 100) : 0;

  if (miniMode) {
    return (
      <div className="fixed bottom-4 right-4 z-40">
        <div className="relative overflow-hidden rounded-[20px] border border-white/[0.1] bg-[#121215]/85 backdrop-blur-2xl px-3.5 py-2.5 shadow-[0_20px_60px_rgba(0,0,0,0.65)] flex items-center gap-3 w-[340px] max-w-[calc(100vw-32px)]">
          {currentTrack?.thumbnail && (
            <img
              src={currentTrack.thumbnail}
              alt=""
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-15 blur-2xl scale-150"
            />
          )}

          <button
            type="button"
            disabled={!currentTrack}
            title={currentTrack ? 'Show About the artist, Credits & Queue' : undefined}
            onClick={() => currentTrack && onClickArtwork(currentTrack)}
            className="relative flex h-10 w-10 shrink-0 overflow-hidden rounded-xl bg-zinc-900 border border-white/[0.08] hover:border-white/30 transition cursor-pointer disabled:cursor-default"
          >
            {currentTrack ? (
              <ArtworkImage
                src={currentTrack.thumbnail}
                videoId={currentTrack.videoId}
                alt={currentTrack.title}
                loading="eager"
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="h-full w-full bg-white/[0.04]" />
            )}
          </button>

          <div className="relative min-w-0 flex-1">
            {currentTrack ? (
              <button
                type="button"
                title={`Go to album${currentTrack.album ? `: ${currentTrack.album}` : ''}`}
                onClick={() => onClickTitle(currentTrack)}
                className="block max-w-full truncate text-left text-xs font-semibold text-[#FAFAFA] hover:underline cursor-pointer"
              >
                {currentTrack.title}
              </button>
            ) : (
              <div className="truncate text-xs font-semibold text-[#FAFAFA]">
                Ready to stream
              </div>
            )}
            <div className="truncate text-[11px] text-[#A1A1AA]">
              {currentTrack ? currentTrack.artist : 'Select a track'}
            </div>
          </div>

          <div className="relative flex items-center gap-1">
            <button
              type="button"
              disabled={!currentTrack}
              onClick={onPrev}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#A1A1AA] hover:text-white disabled:opacity-30 cursor-pointer"
            >
              <SkipBack className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              disabled={!currentTrack}
              onClick={onTogglePlay}
              className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-[#FAFAFA] text-[#09090B] hover:scale-105 disabled:opacity-40 transition cursor-pointer"
            >
              {isLoadingStream ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : isPlaying ? (
                <Pause className="h-4 w-4 fill-current" />
              ) : (
                <Play className="h-4 w-4 fill-current ml-0.5" />
              )}
            </button>
            <button
              type="button"
              disabled={!currentTrack}
              onClick={onNext}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#A1A1AA] hover:text-white disabled:opacity-30 cursor-pointer"
            >
              <SkipForward className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              title="Expand Player"
              onClick={onToggleMiniMode}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#A1A1AA] hover:text-white hover:bg-white/[0.08] cursor-pointer"
            >
              <Maximize2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <footer className="hud-text-shadow">
      <div className="relative rounded-2xl sm:rounded-[18px] bg-[#0f0f16]/60 md:bg-[#0f0f16]/45 backdrop-blur-xl backdrop-saturate-[180%] border border-white/[0.14] px-3 py-2 sm:px-3.5 shadow-[0_16px_45px_rgba(0,0,0,0.65)]">
        {/* Compact Native-Style Mobile Mini-Player (< md) — Tap to Expand Full-Screen Sheet */}
        <div className="flex flex-col gap-1.5 md:hidden">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              disabled={!currentTrack}
              onClick={() =>
                currentTrack &&
                (onExpandMobilePlayer ? onExpandMobilePlayer() : onClickArtwork(currentTrack))
              }
              className="relative h-10 w-10 shrink-0 overflow-hidden rounded-xl bg-zinc-900 border border-white/[0.12] shadow"
            >
              {currentTrack ? (
                <ArtworkImage
                  src={currentTrack.thumbnail}
                  videoId={currentTrack.videoId}
                  alt={currentTrack.title}
                  loading="eager"
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center text-[9px] text-zinc-600">
                  MONO
                </div>
              )}
            </button>

            <div
              onClick={() =>
                currentTrack &&
                (onExpandMobilePlayer ? onExpandMobilePlayer() : onClickTitle(currentTrack))
              }
              className="min-w-0 flex-1 cursor-pointer"
            >
              {currentTrack ? (
                <div className="truncate text-left text-[13px] font-semibold text-[#FAFAFA] leading-tight">
                  {currentTrack.title}
                </div>
              ) : (
                <div className="truncate text-[13px] font-semibold text-[#FAFAFA] leading-tight">
                  Nothing playing
                </div>
              )}
              <div className="flex items-center gap-1.5 truncate text-[11px] text-[#A1A1AA]">
                <span className="truncate">
                  {currentTrack ? currentTrack.artist : 'Tap any track to play'}
                </span>
                {sleepTimer.type !== 'off' && (
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-indigo-500/20 border border-indigo-400/30 px-1.5 py-0.5 font-mono-tabular text-[9px] font-semibold text-indigo-200">
                    <Moon className="h-2.5 w-2.5 fill-current text-indigo-300" />
                    {sleepTimer.type === 'end_of_track'
                      ? 'Akhir'
                      : sleepRemainingSeconds !== null
                      ? formatSleepCountdown(sleepRemainingSeconds)
                      : ''}
                  </span>
                )}
              </div>
            </div>

            <div className="flex items-center gap-0.5 shrink-0">
              {currentTrack && (
                <button
                  type="button"
                  onClick={() => onToggleLike(currentTrack)}
                  className={`inline-flex h-8 w-8 items-center justify-center rounded-lg ${
                    isLiked ? 'text-rose-400' : 'text-[#A1A1AA]'
                  }`}
                >
                  <Heart className={`h-4 w-4 ${isLiked ? 'fill-current' : ''}`} />
                </button>
              )}

              <button
                type="button"
                onClick={() => onOpenContextTab('lyrics')}
                className={`inline-flex h-8 w-8 items-center justify-center rounded-lg ${
                  contextOpen && contextTab === 'lyrics'
                    ? 'bg-white/[0.14] text-[#FAFAFA]'
                    : 'text-[#A1A1AA]'
                }`}
              >
                <Mic2 className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={onToggleCinemaMode}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#A1A1AA]"
              >
                <EyeOff className="h-4 w-4" />
              </button>

              <button
                type="button"
                disabled={!currentTrack}
                onClick={onTogglePlay}
                className="mx-0.5 inline-flex h-9 w-9 items-center justify-center rounded-full bg-[#FAFAFA] text-[#09090B] shadow disabled:opacity-40"
              >
                {isLoadingStream ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : isPlaying ? (
                  <Pause className="h-4 w-4 fill-current" />
                ) : (
                  <Play className="h-4 w-4 fill-current ml-0.5" />
                )}
              </button>

              <button
                type="button"
                disabled={!currentTrack}
                onClick={onNext}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#FAFAFA] disabled:opacity-30"
              >
                <SkipForward className="h-4 w-4 fill-current" />
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2 px-0.5">
            <span className="font-mono-tabular text-[9px] text-[#A1A1AA]">
              {formatTime(currentTime)}
            </span>
            <div className="relative flex h-3 flex-1 items-center">
              <div className="h-[3px] w-full rounded-full bg-white/[0.14] overflow-hidden">
                <div
                  className="h-full rounded-full bg-[#FAFAFA]"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
              <input
                type="range"
                min={0}
                max={effectiveDuration || 100}
                step={0.25}
                value={Math.min(currentTime, effectiveDuration || 100)}
                disabled={!currentTrack || effectiveDuration <= 0}
                onChange={(e) => onSeek(Number(e.target.value))}
                aria-label="Seek audio position"
                className="absolute inset-0 h-full w-full opacity-0"
              />
            </div>
            <span className="font-mono-tabular text-[9px] text-[#A1A1AA]">
              {formatTime(effectiveDuration)}
            </span>
          </div>
        </div>

        {/* Desktop 3-Column Layout (md+) */}
        <div className="relative hidden md:grid md:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)_auto] items-center gap-2.5 md:gap-3">
          {/* Left: Track Metadata + Like + Add to Playlist */}
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              disabled={!currentTrack}
              title={currentTrack ? 'Show About the artist, Credits & Next in queue' : undefined}
              onClick={() => currentTrack && onClickArtwork(currentTrack)}
              className={`group relative h-10 w-10 shrink-0 overflow-hidden rounded-xl bg-zinc-900 border shadow-md transition cursor-pointer disabled:cursor-default ${
                contextOpen && contextTab === 'details'
                  ? 'border-emerald-400/60 ring-2 ring-emerald-400/20'
                  : 'border-white/[0.1] hover:border-white/35 hover:scale-[1.03]'
              }`}
            >
              {currentTrack ? (
                <ArtworkImage
                  src={currentTrack.thumbnail}
                  videoId={currentTrack.videoId}
                  alt={currentTrack.title}
                  loading="eager"
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center text-[9px] text-zinc-600">
                  MONO
                </div>
              )}
            </button>

            <div className="min-w-0 flex-1">
              {currentTrack ? (
                <button
                  type="button"
                  title={`Open album${currentTrack.album ? `: ${currentTrack.album}` : ''}`}
                  onClick={() => onClickTitle(currentTrack)}
                  className="block max-w-full truncate text-left text-[13px] font-semibold text-[#FAFAFA] hover:underline decoration-white/70 underline-offset-2 cursor-pointer leading-tight"
                >
                  {currentTrack.title}
                </button>
              ) : (
                <div className="truncate text-[13px] font-semibold text-[#FAFAFA] leading-tight">
                  Nothing playing
                </div>
              )}
              <div className="truncate text-[11px] text-[#A1A1AA] mt-0.5">
                {currentTrack ? currentTrack.artist : 'Pick any track to stream'}
              </div>
            </div>

            {currentTrack && (
              <div className="flex items-center gap-0.5 shrink-0">
                <button
                  type="button"
                  title={isLiked ? 'Unlike song' : 'Like song'}
                  onClick={() => onToggleLike(currentTrack)}
                  className={`inline-flex h-7 w-7 items-center justify-center rounded-lg transition cursor-pointer ${
                    isLiked
                      ? 'text-rose-400 hover:bg-white/[0.08]'
                      : 'text-[#A1A1AA] hover:text-white hover:bg-white/[0.08]'
                  }`}
                >
                  <Heart className={`h-3.5 w-3.5 ${isLiked ? 'fill-current' : ''}`} />
                </button>
                <PlaylistDropdown
                  track={currentTrack}
                  playlists={playlists}
                  onAddToPlaylist={onAddToPlaylist}
                  onCreatePlaylistClick={onCreatePlaylistClick}
                  direction="up"
                  align="left"
                  triggerClassName="!h-7 !w-7"
                />
              </div>
            )}
          </div>

          {/* Center: Transport Controls + Scrubbable Progress Bar */}
          <div className="flex flex-col items-center gap-1">
            <div className="flex items-center gap-1.5 sm:gap-2">
              <button
                type="button"
                title="Shuffle"
                onClick={onToggleShuffle}
                className={`inline-flex h-7 w-7 items-center justify-center rounded-lg transition cursor-pointer ${
                  shuffle
                    ? 'text-emerald-400 bg-emerald-400/10'
                    : 'text-[#A1A1AA] hover:text-white hover:bg-white/[0.07]'
                }`}
              >
                <Shuffle className="h-3.5 w-3.5" />
              </button>

              <button
                type="button"
                title="Previous"
                disabled={!currentTrack}
                onClick={onPrev}
                className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-[#FAFAFA] hover:bg-white/[0.08] disabled:opacity-30 transition cursor-pointer"
              >
                <SkipBack className="h-3.5 w-3.5 fill-current" />
              </button>

              <button
                type="button"
                title={isPlaying ? 'Pause' : 'Play'}
                disabled={!currentTrack}
                onClick={onTogglePlay}
                className="inline-flex h-8.5 w-8.5 items-center justify-center rounded-full bg-[#FAFAFA] text-[#09090B] shadow-md hover:scale-105 active:scale-95 disabled:opacity-40 transition cursor-pointer"
              >
                {isLoadingStream ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : isPlaying ? (
                  <Pause className="h-3.5 w-3.5 fill-current" />
                ) : (
                  <Play className="h-3.5 w-3.5 fill-current ml-0.5" />
                )}
              </button>

              <button
                type="button"
                title="Next"
                disabled={!currentTrack}
                onClick={onNext}
                className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-[#FAFAFA] hover:bg-white/[0.08] disabled:opacity-30 transition cursor-pointer"
              >
                <SkipForward className="h-3.5 w-3.5 fill-current" />
              </button>

              <button
                type="button"
                title={`Repeat: ${repeat}`}
                onClick={onCycleRepeat}
                className={`inline-flex h-7 w-7 items-center justify-center rounded-lg transition cursor-pointer ${
                  repeat !== 'off'
                    ? 'text-emerald-400 bg-emerald-400/10'
                    : 'text-[#A1A1AA] hover:text-white hover:bg-white/[0.07]'
                }`}
              >
                {repeat === 'one' ? (
                  <Repeat1 className="h-3.5 w-3.5" />
                ) : (
                  <Repeat className="h-3.5 w-3.5" />
                )}
              </button>
            </div>

            {/* Scrubbable Progress Bar */}
            <div className="flex w-full max-w-md items-center gap-2">
              <span className="font-mono-tabular w-9 text-right text-[10px] text-[#A1A1AA]">
                {formatTime(currentTime)}
              </span>

              <div className="group relative flex h-3.5 flex-1 items-center">
                <div className="h-1 w-full rounded-full bg-white/[0.12] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#FAFAFA] transition-[width] duration-75"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
                <input
                  type="range"
                  min={0}
                  max={effectiveDuration || 100}
                  step={0.25}
                  value={Math.min(currentTime, effectiveDuration || 100)}
                  disabled={!currentTrack || effectiveDuration <= 0}
                  onChange={(e) => onSeek(Number(e.target.value))}
                  aria-label="Seek audio position"
                  className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                />
              </div>

              <span className="font-mono-tabular w-9 text-[10px] text-[#A1A1AA]">
                {formatTime(effectiveDuration)}
              </span>
            </div>
          </div>

          {/* Right: Sleep Timer, Automix, MV/Cover Toggle, Cinema Mode, Panel Toggles, Mute & Volume */}
          <div className="hidden md:flex items-center justify-end gap-0.5">
            <SleepTimerMenu
              sleepTimer={sleepTimer}
              remainingSeconds={sleepRemainingSeconds}
              onSelectMinutes={onSetSleepMinutes}
              onSelectEndOfTrack={onSetSleepEndOfTrack}
              onExtendMinutes={onExtendSleepMinutes}
              onCancel={onCancelSleepTimer}
              variant="desktop"
              hasCurrentTrack={Boolean(currentTrack)}
            />

            <button
              type="button"
              title={
                automix
                  ? 'Automix Crossfade: ON (6s smooth blend)'
                  : 'Automix Crossfade: OFF'
              }
              onClick={onToggleAutomix}
              className={`inline-flex h-7 items-center gap-1 rounded-lg px-2 text-[11px] font-medium transition cursor-pointer ${
                automix
                  ? 'bg-amber-400/15 text-amber-300 border border-amber-400/25'
                  : 'text-[#A1A1AA] hover:text-white hover:bg-white/[0.08]'
              }`}
            >
              <Sparkles className="h-3 w-3" />
              <span className="hidden xl:inline">Mix</span>
            </button>

            <button
              type="button"
              title={bgMode === 'mv' ? 'Switch to Cover Art' : 'Switch to MV Mode'}
              onClick={onToggleBgMode}
              className={`inline-flex h-7 items-center gap-1 rounded-lg px-2 text-[11px] font-medium transition cursor-pointer ${
                bgMode === 'mv'
                  ? 'bg-emerald-400/15 text-emerald-300 border border-emerald-400/25'
                  : 'text-[#A1A1AA] hover:text-white hover:bg-white/[0.08]'
              }`}
            >
              {bgMode === 'mv' ? (
                <Film className="h-3.5 w-3.5" />
              ) : (
                <ImageIcon className="h-3.5 w-3.5" />
              )}
              <span className="hidden 2xl:inline">{bgMode === 'mv' ? 'MV' : 'Cover'}</span>
            </button>

            <button
              type="button"
              title="Cinema Mode (Hide HUD)"
              onClick={onToggleCinemaMode}
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-[#A1A1AA] hover:text-white hover:bg-white/[0.08] transition cursor-pointer"
            >
              <EyeOff className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              title="Synced Lyrics"
              onClick={() => onOpenContextTab('lyrics')}
              className={`inline-flex h-7 w-7 items-center justify-center rounded-lg transition cursor-pointer ${
                contextOpen && contextTab === 'lyrics'
                  ? 'bg-white/[0.14] text-[#FAFAFA]'
                  : 'text-[#A1A1AA] hover:text-white hover:bg-white/[0.08]'
              }`}
            >
              <Mic2 className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              title="Up Next Queue"
              onClick={() => onOpenContextTab('queue')}
              className={`inline-flex h-7 w-7 items-center justify-center rounded-lg transition cursor-pointer ${
                contextOpen && contextTab === 'queue'
                  ? 'bg-white/[0.14] text-[#FAFAFA]'
                  : 'text-[#A1A1AA] hover:text-white hover:bg-white/[0.08]'
              }`}
            >
              <ListMusic className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              title="Compact Mini-Player"
              onClick={onToggleMiniMode}
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-[#A1A1AA] hover:text-white hover:bg-white/[0.08] transition cursor-pointer"
            >
              <Minimize2 className="h-3.5 w-3.5" />
            </button>

            <div className="mx-0.5 h-3.5 w-px bg-white/[0.1]" />

            <button
              type="button"
              title={isMuted ? 'Unmute' : 'Mute'}
              onClick={onToggleMute}
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-[#A1A1AA] hover:text-white hover:bg-white/[0.08] transition cursor-pointer"
            >
              {isMuted || volume === 0 ? (
                <VolumeX className="h-3.5 w-3.5" />
              ) : (
                <Volume2 className="h-3.5 w-3.5" />
              )}
            </button>

            <div className="relative flex h-4 w-16 xl:w-20 items-center">
              <div className="h-1 w-full rounded-full bg-white/[0.12] overflow-hidden">
                <div
                  className="h-full rounded-full bg-[#FAFAFA]"
                  style={{ width: `${(isMuted ? 0 : volume) * 100}%` }}
                />
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={isMuted ? 0 : volume}
                onChange={(e) => onVolumeChange(Number(e.target.value))}
                aria-label="Volume"
                className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
              />
            </div>
          </div>
        </div>
      </div>
    </footer>
  );
};
