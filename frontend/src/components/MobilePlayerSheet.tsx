import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  EyeOff,
  Film,
  Heart,
  Image as ImageIcon,
  Info,
  ListMusic,
  Loader2,
  Mic2,
  Music2,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type {
  LyricsResponse,
  PlaylistSummary,
  RepeatMode,
  Track,
  TrackDetails,
} from '../types/music';
import { formatTime } from '../utils/format';
import { ArtworkImage } from './ArtworkImage';
import { PlaylistDropdown } from './PlaylistMenu';
import { SleepTimerMenu, type SleepTimerMode } from './SleepTimerMenu';

type MobileSheetView = 'player' | 'lyrics' | 'queue' | 'details';

interface MobilePlayerSheetProps {
  isOpen: boolean;
  onClose: () => void;
  currentTrack: Track | null;
  isPlaying: boolean;
  isLoadingStream: boolean;
  currentTime: number;
  duration: number;
  shuffle: boolean;
  repeat: RepeatMode;
  isLiked: boolean;
  automix: boolean;
  sleepTimer: SleepTimerMode;
  sleepRemainingSeconds: number | null;
  onSetSleepMinutes: (minutes: number) => void;
  onSetSleepEndOfTrack: () => void;
  onExtendSleepMinutes: (minutes: number) => void;
  onCancelSleepTimer: () => void;
  bgMode: 'cover' | 'mv';
  mvVideoUrl: string | null;
  playlists: PlaylistSummary[];
  lyrics: LyricsResponse | null;
  lyricsLoading: boolean;
  trackDetails: TrackDetails | null;
  trackDetailsLoading: boolean;
  queue: Track[];
  onTogglePlay: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSeek: (time: number) => void;
  onToggleShuffle: () => void;
  onCycleRepeat: () => void;
  onToggleLike: (track: Track) => void;
  onToggleAutomix: () => void;
  onToggleBgMode: () => void;
  onEnterCinemaMode: () => void;
  onAddToPlaylist: (playlistId: number, track: Track) => Promise<void>;
  onCreatePlaylistClick: () => void;
  onOpenAlbum: (track: Track) => void;
  onPlayTrackFromQueue: (track: Track, newQueue?: Track[]) => void;
  onRemoveFromQueue: (index: number) => void;
  onReorderQueue: (fromIndex: number, toIndex: number) => void;
  onClearQueue: () => void;
  onGenerateRadioMix?: () => void;
}

export const MobilePlayerSheet: React.FC<MobilePlayerSheetProps> = ({
  isOpen,
  onClose,
  currentTrack,
  isPlaying,
  isLoadingStream,
  currentTime,
  duration,
  shuffle,
  repeat,
  isLiked,
  automix,
  sleepTimer,
  sleepRemainingSeconds,
  onSetSleepMinutes,
  onSetSleepEndOfTrack,
  onExtendSleepMinutes,
  onCancelSleepTimer,
  bgMode,
  mvVideoUrl,
  playlists,
  lyrics,
  lyricsLoading,
  trackDetails,
  trackDetailsLoading,
  queue,
  onTogglePlay,
  onPrev,
  onNext,
  onSeek,
  onToggleShuffle,
  onCycleRepeat,
  onToggleLike,
  onToggleAutomix,
  onToggleBgMode,
  onEnterCinemaMode,
  onAddToPlaylist,
  onCreatePlaylistClick,
  onOpenAlbum,
  onPlayTrackFromQueue,
  onRemoveFromQueue,
  onReorderQueue,
  onClearQueue,
  onGenerateRadioMix,
}) => {
  const [view, setView] = useState<MobileSheetView>('player');
  const activeLyricRef = useRef<HTMLButtonElement | null>(null);
  const lyricsScrollRef = useRef<HTMLDivElement | null>(null);

  const effectiveDuration = duration > 0 ? duration : currentTrack?.duration || 0;
  const progressPct =
    effectiveDuration > 0 ? Math.min(100, (currentTime / effectiveDuration) * 100) : 0;

  const activeLineIndex = useMemo(() => {
    if (!lyrics?.synced || !lyrics.lines.length) return -1;
    let idx = -1;
    for (let i = 0; i < lyrics.lines.length; i++) {
      if (lyrics.lines[i].time <= currentTime + 0.18) {
        idx = i;
      } else {
        break;
      }
    }
    return idx;
  }, [lyrics, currentTime]);

  useEffect(() => {
    if (!isOpen || view !== 'lyrics') return;
    const container = lyricsScrollRef.current;
    const lineEl = activeLyricRef.current;
    if (!container || !lineEl) return;
    const desired = lineEl.offsetTop - container.clientHeight * 0.38 + lineEl.offsetHeight / 2;
    container.scrollTo({ top: Math.max(0, desired), behavior: 'smooth' });
  }, [activeLineIndex, isOpen, view]);

  if (!isOpen || !currentTrack) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-[#09090B] text-[#FAFAFA] overflow-hidden"
      style={{
        paddingTop: 'max(0.75rem, env(safe-area-inset-top))',
        paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))',
      }}
    >
      {/* Blurred Ambient Artwork Background */}
      <div className="pointer-events-none absolute inset-0 z-0 overflow-hidden">
        <ArtworkImage
          src={currentTrack.thumbnail}
          videoId={currentTrack.videoId}
          className="h-full w-full object-cover scale-125 blur-3xl opacity-45 saturate-150"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-black/55 via-[#09090B]/75 to-[#09090B]/95" />
      </div>

      {/* Top Header */}
      <div className="relative z-10 flex items-center justify-between px-4 py-2">
        <button
          type="button"
          onClick={onClose}
          aria-label="Minimize player"
          className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-white/[0.08] border border-white/[0.1] text-[#FAFAFA] active:scale-95 transition cursor-pointer"
        >
          <ChevronDown className="h-5 w-5" />
        </button>

        <div className="min-w-0 px-3 text-center">
          <div className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#A1A1AA]">
            Now Playing
          </div>
          <button
            type="button"
            onClick={() => {
              onOpenAlbum(currentTrack);
              onClose();
            }}
            className="max-w-[200px] truncate text-xs font-medium text-[#FAFAFA]/90 hover:underline"
          >
            {currentTrack.album || 'MONOFLOW Stream'}
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <SleepTimerMenu
            sleepTimer={sleepTimer}
            remainingSeconds={sleepRemainingSeconds}
            onSelectMinutes={onSetSleepMinutes}
            onSelectEndOfTrack={onSetSleepEndOfTrack}
            onExtendMinutes={onExtendSleepMinutes}
            onCancel={onCancelSleepTimer}
            variant="mobile"
            hasCurrentTrack={Boolean(currentTrack)}
          />

          <button
            type="button"
            onClick={onToggleBgMode}
            title={bgMode === 'mv' ? 'Switch to Cover' : 'Switch to MV'}
            className={`inline-flex h-9 items-center gap-1 rounded-full px-2.5 text-[11px] font-semibold border transition cursor-pointer ${
              bgMode === 'mv'
                ? 'bg-emerald-400/20 border-emerald-400/35 text-emerald-300'
                : 'bg-white/[0.08] border-white/[0.1] text-[#A1A1AA]'
            }`}
          >
            {bgMode === 'mv' ? <Film className="h-3.5 w-3.5" /> : <ImageIcon className="h-3.5 w-3.5" />}
            <span>{bgMode === 'mv' ? 'MV' : 'Art'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onClose();
              onEnterCinemaMode();
            }}
            title="Cinema Mode"
            className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-white/[0.08] border border-white/[0.1] text-[#A1A1AA] hover:text-white cursor-pointer"
          >
            <EyeOff className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Main Content Body */}
      <div className="relative z-10 flex-1 min-h-0 flex flex-col px-5 pt-2 pb-3 overflow-hidden">
        {view === 'player' && (
          <div className="flex-1 min-h-0 flex flex-col justify-between gap-4">
            {/* Artwork / MV Stage */}
            <div className="flex-1 min-h-0 flex items-center justify-center py-1">
              <div className="relative aspect-square w-full max-w-[330px] max-h-full overflow-hidden rounded-3xl bg-zinc-900 border border-white/[0.14] shadow-[0_28px_70px_rgba(0,0,0,0.75)]">
                {bgMode === 'mv' && mvVideoUrl ? (
                  <video
                    key={mvVideoUrl}
                    src={mvVideoUrl}
                    autoPlay
                    loop
                    muted
                    playsInline
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <ArtworkImage
                    src={currentTrack.thumbnail}
                    videoId={currentTrack.videoId}
                    alt={currentTrack.title}
                    loading="eager"
                    className="h-full w-full object-cover"
                  />
                )}
              </div>
            </div>

            {/* Track Info + Like & Playlist */}
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <button
                    type="button"
                    onClick={() => {
                      onOpenAlbum(currentTrack);
                      onClose();
                    }}
                    className="block max-w-full truncate text-left text-xl font-bold tracking-tight text-[#FAFAFA]"
                  >
                    {currentTrack.title}
                  </button>
                  <div className="truncate text-sm text-[#A1A1AA] mt-0.5">
                    {currentTrack.artist}
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => onToggleLike(currentTrack)}
                    className={`inline-flex h-10 w-10 items-center justify-center rounded-full border transition cursor-pointer ${
                      isLiked
                        ? 'bg-rose-500/15 border-rose-400/30 text-rose-400'
                        : 'bg-white/[0.06] border-white/[0.1] text-[#A1A1AA]'
                    }`}
                  >
                    <Heart className={`h-5 w-5 ${isLiked ? 'fill-current' : ''}`} />
                  </button>
                  <PlaylistDropdown
                    track={currentTrack}
                    playlists={playlists}
                    onAddToPlaylist={onAddToPlaylist}
                    onCreatePlaylistClick={onCreatePlaylistClick}
                    direction="up"
                    align="right"
                    triggerClassName="!h-10 !w-10 !rounded-full bg-white/[0.06] border border-white/[0.1]"
                  />
                </div>
              </div>

              {/* Scrubbable Progress Bar */}
              <div className="space-y-1.5">
                <div className="relative flex h-5 items-center">
                  <div className="h-1.5 w-full rounded-full bg-white/[0.16] overflow-hidden">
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
                    disabled={effectiveDuration <= 0}
                    onChange={(e) => onSeek(Number(e.target.value))}
                    aria-label="Seek audio position"
                    className="absolute inset-0 h-full w-full opacity-0 cursor-pointer"
                  />
                </div>
                <div className="flex items-center justify-between font-mono-tabular text-[11px] text-[#A1A1AA]">
                  <span>{formatTime(currentTime)}</span>
                  <button
                    type="button"
                    onClick={onToggleAutomix}
                    className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-sans font-semibold border transition ${
                      automix
                        ? 'bg-amber-400/15 border-amber-400/30 text-amber-300'
                        : 'bg-white/[0.05] border-white/[0.08] text-[#A1A1AA]'
                    }`}
                  >
                    <Sparkles className="h-2.5 w-2.5" />
                    <span>{automix ? 'Automix ON' : 'Automix OFF'}</span>
                  </button>
                  <span>{formatTime(effectiveDuration)}</span>
                </div>
              </div>

              {/* Primary Transport Controls */}
              <div className="flex items-center justify-between px-2 py-1">
                <button
                  type="button"
                  onClick={onToggleShuffle}
                  className={`inline-flex h-10 w-10 items-center justify-center rounded-full transition cursor-pointer ${
                    shuffle ? 'text-emerald-400 bg-emerald-400/15' : 'text-[#A1A1AA]'
                  }`}
                >
                  <Shuffle className="h-5 w-5" />
                </button>

                <button
                  type="button"
                  onClick={onPrev}
                  className="inline-flex h-12 w-12 items-center justify-center rounded-full text-[#FAFAFA] active:scale-90 transition cursor-pointer"
                >
                  <SkipBack className="h-6 w-6 fill-current" />
                </button>

                <button
                  type="button"
                  onClick={onTogglePlay}
                  className="inline-flex h-16 w-16 items-center justify-center rounded-full bg-[#FAFAFA] text-[#09090B] shadow-xl active:scale-95 transition cursor-pointer"
                >
                  {isLoadingStream ? (
                    <Loader2 className="h-7 w-7 animate-spin" />
                  ) : isPlaying ? (
                    <Pause className="h-7 w-7 fill-current" />
                  ) : (
                    <Play className="h-7 w-7 fill-current ml-1" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={onNext}
                  className="inline-flex h-12 w-12 items-center justify-center rounded-full text-[#FAFAFA] active:scale-90 transition cursor-pointer"
                >
                  <SkipForward className="h-6 w-6 fill-current" />
                </button>

                <button
                  type="button"
                  onClick={onCycleRepeat}
                  className={`inline-flex h-10 w-10 items-center justify-center rounded-full transition cursor-pointer ${
                    repeat !== 'off' ? 'text-emerald-400 bg-emerald-400/15' : 'text-[#A1A1AA]'
                  }`}
                >
                  {repeat === 'one' ? (
                    <Repeat1 className="h-5 w-5" />
                  ) : (
                    <Repeat className="h-5 w-5" />
                  )}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Synced Lyrics Sub-View */}
        {view === 'lyrics' && (
          <div className="flex-1 min-h-0 flex flex-col">
            <div ref={lyricsScrollRef} className="flex-1 overflow-y-auto py-4 space-y-3 px-1">
              {lyricsLoading ? (
                <div className="flex h-full items-center justify-center text-sm text-[#A1A1AA]">
                  <Loader2 className="h-5 w-5 animate-spin mr-2" />
                  <span>Loading lyrics...</span>
                </div>
              ) : lyrics?.synced && lyrics.lines.length > 0 ? (
                lyrics.lines.map((line, idx) => {
                  const active = idx === activeLineIndex;
                  return (
                    <button
                      key={`${line.time}-${idx}`}
                      ref={active ? activeLyricRef : undefined}
                      type="button"
                      onClick={() => onSeek(line.time)}
                      className={`block w-full text-left rounded-xl px-2 py-1.5 transition-all cursor-pointer ${
                        active
                          ? 'text-2xl font-extrabold text-white scale-[1.01]'
                          : idx < activeLineIndex
                          ? 'text-lg font-semibold text-white/35'
                          : 'text-lg font-semibold text-white/55'
                      }`}
                    >
                      {line.text || '♪'}
                    </button>
                  );
                })
              ) : lyrics?.plainLyrics ? (
                <pre className="whitespace-pre-wrap font-sans text-base leading-relaxed text-white/85">
                  {lyrics.plainLyrics}
                </pre>
              ) : (
                <div className="flex h-full flex-col items-center justify-center text-center text-sm text-[#A1A1AA]">
                  <Mic2 className="h-8 w-8 mb-2 opacity-40" />
                  <p>Lyrics not available for this track</p>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Queue Sub-View */}
        {view === 'queue' && (
          <div className="flex-1 min-h-0 flex flex-col">
            <div className="flex items-center justify-between pb-2.5">
              <span className="text-xs font-semibold uppercase tracking-wider text-[#A1A1AA]">
                Up Next ({queue.length})
              </span>
              <div className="flex items-center gap-2">
                {onGenerateRadioMix && (
                  <button
                    type="button"
                    onClick={onGenerateRadioMix}
                    className="inline-flex items-center gap-1 rounded-lg bg-white/[0.08] px-2.5 py-1 text-xs font-medium text-[#FAFAFA]"
                  >
                    <Sparkles className="h-3 w-3 text-emerald-400" />
                    <span>Radio Mix</span>
                  </button>
                )}
                {queue.length > 0 && (
                  <button
                    type="button"
                    onClick={onClearQueue}
                    className="rounded-lg bg-white/[0.06] px-2.5 py-1 text-xs text-[#A1A1AA]"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto space-y-1.5">
              {queue.length === 0 ? (
                <div className="flex h-full flex-col items-center justify-center text-center text-sm text-[#A1A1AA]">
                  <ListMusic className="h-8 w-8 mb-2 opacity-40" />
                  <p>Queue is empty</p>
                </div>
              ) : (
                queue.map((track, idx) => (
                  <div
                    key={`${track.videoId}-${idx}`}
                    className="flex items-center gap-2.5 rounded-xl bg-white/[0.04] border border-white/[0.06] p-2"
                  >
                    <div
                      onClick={() => onPlayTrackFromQueue(track, queue.slice(idx + 1))}
                      className="h-10 w-10 shrink-0 overflow-hidden rounded-lg bg-zinc-900 cursor-pointer"
                    >
                      <ArtworkImage
                        src={track.thumbnail}
                        videoId={track.videoId}
                        alt={track.title}
                        className="h-full w-full object-cover"
                      />
                    </div>
                    <div
                      onClick={() => onPlayTrackFromQueue(track, queue.slice(idx + 1))}
                      className="min-w-0 flex-1 cursor-pointer"
                    >
                      <div className="truncate text-xs font-semibold text-[#FAFAFA]">
                        {track.title}
                      </div>
                      <div className="truncate text-[11px] text-[#A1A1AA]">{track.artist}</div>
                    </div>
                    <div className="flex items-center gap-0.5 shrink-0">
                      {idx > 0 && (
                        <button
                          type="button"
                          onClick={() => onReorderQueue(idx, idx - 1)}
                          className="p-1.5 text-[#A1A1AA] active:text-white"
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                      )}
                      {idx < queue.length - 1 && (
                        <button
                          type="button"
                          onClick={() => onReorderQueue(idx, idx + 1)}
                          className="p-1.5 text-[#A1A1AA] active:text-white"
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onRemoveFromQueue(idx)}
                        className="p-1.5 text-[#A1A1AA] active:text-rose-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* Artist & Credits Sub-View */}
        {view === 'details' && (
          <div className="flex-1 min-h-0 overflow-y-auto space-y-4 py-2">
            {trackDetailsLoading ? (
              <div className="flex h-full items-center justify-center text-sm text-[#A1A1AA]">
                <Loader2 className="h-5 w-5 animate-spin mr-2" />
                <span>Loading artist details...</span>
              </div>
            ) : trackDetails ? (
              <>
                <div className="rounded-2xl bg-white/[0.05] border border-white/[0.08] p-4 space-y-3">
                  <div className="flex items-center gap-3">
                    {trackDetails.aboutArtist.thumbnail && (
                      <img
                        src={trackDetails.aboutArtist.thumbnail}
                        alt={trackDetails.aboutArtist.name}
                        className="h-14 w-14 rounded-full object-cover border border-white/[0.12]"
                      />
                    )}
                    <div>
                      <div className="text-base font-bold text-[#FAFAFA]">
                        {trackDetails.aboutArtist.name}
                      </div>
                      {trackDetails.aboutArtist.subscribers && (
                        <div className="text-xs text-[#A1A1AA]">
                          {trackDetails.aboutArtist.subscribers} subscribers
                        </div>
                      )}
                    </div>
                  </div>
                  {trackDetails.aboutArtist.description && (
                    <p className="text-xs leading-relaxed text-[#A1A1AA]">
                      {trackDetails.aboutArtist.description}
                    </p>
                  )}
                </div>

                {trackDetails.credits.length > 0 && (
                  <div className="rounded-2xl bg-white/[0.05] border border-white/[0.08] p-4 space-y-2.5">
                    <div className="text-xs font-semibold uppercase tracking-wider text-[#A1A1AA]">
                      Credits
                    </div>
                    {trackDetails.credits.map((c, i) => (
                      <div key={i} className="flex items-center justify-between text-xs">
                        <span className="font-medium text-[#FAFAFA]">{c.name}</span>
                        <span className="text-[#A1A1AA]">{c.role}</span>
                      </div>
                    ))}
                  </div>
                )}
              </>
            ) : (
              <div className="flex h-full items-center justify-center text-sm text-[#A1A1AA]">
                No artist details available.
              </div>
            )}
          </div>
        )}

        {/* Mini Transport Strip when viewing Lyrics / Queue / Details */}
        {view !== 'player' && (
          <div className="mt-2 flex items-center gap-3 rounded-2xl bg-white/[0.06] border border-white/[0.1] px-3 py-2">
            <div className="min-w-0 flex-1">
              <div className="truncate text-xs font-semibold text-[#FAFAFA]">
                {currentTrack.title}
              </div>
              <div className="truncate text-[11px] text-[#A1A1AA]">{currentTrack.artist}</div>
            </div>
            <button
              type="button"
              onClick={onTogglePlay}
              className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-[#FAFAFA] text-[#09090B]"
            >
              {isPlaying ? (
                <Pause className="h-4 w-4 fill-current" />
              ) : (
                <Play className="h-4 w-4 fill-current ml-0.5" />
              )}
            </button>
            <button
              type="button"
              onClick={onNext}
              className="inline-flex h-8 w-8 items-center justify-center text-[#FAFAFA]"
            >
              <SkipForward className="h-4 w-4 fill-current" />
            </button>
          </div>
        )}
      </div>

      {/* Bottom Mode Switcher Pills */}
      <div className="relative z-10 px-5 pt-1 pb-2">
        <div className="grid grid-cols-4 gap-1.5 rounded-2xl bg-white/[0.06] border border-white/[0.1] p-1">
          {[
            { id: 'player', label: 'Player', icon: <Music2 className="h-3.5 w-3.5" /> },
            { id: 'lyrics', label: 'Lyrics', icon: <Mic2 className="h-3.5 w-3.5" /> },
            { id: 'queue', label: 'Up Next', icon: <ListMusic className="h-3.5 w-3.5" /> },
            { id: 'details', label: 'Artist', icon: <Info className="h-3.5 w-3.5" /> },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setView(tab.id as MobileSheetView)}
              className={`flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold transition cursor-pointer ${
                view === tab.id
                  ? 'bg-[#FAFAFA] text-[#09090B] shadow'
                  : 'text-[#A1A1AA] hover:text-white'
              }`}
            >
              {tab.icon}
              <span>{tab.label}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
