import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  GripVertical,
  Info,
  ListMusic,
  Loader2,
  Maximize2,
  Mic2,
  Play,
  Plus,
  Search,
  Sparkles,
  Trash2,
  User,
  X,
} from 'lucide-react';
import { api } from '../api/client';
import type {
  ContextTab,
  LyricsResponse,
  PlaylistDetail,
  Track,
  TrackDetails,
} from '../types/music';
import { ArtworkImage } from './ArtworkImage';

interface ContextPanelProps {
  isOpen: boolean;
  activeTab: ContextTab;
  onTabChange: (tab: ContextTab) => void;
  onClose: () => void;
  currentTrack: Track | null;
  isPlaying: boolean;
  currentTime: number;
  lyrics: LyricsResponse | null;
  lyricsLoading: boolean;
  trackDetails: TrackDetails | null;
  trackDetailsLoading: boolean;
  onOpenAlbum: (track: Track) => void;
  onSeek: (time: number) => void;
  queue: Track[];
  onPlayTrack: (track: Track, newQueue?: Track[]) => void;
  onRemoveFromQueue: (index: number) => void;
  onReorderQueue: (fromIndex: number, toIndex: number) => void;
  onClearQueue: () => void;
  onGenerateRadioMix?: () => void;
  onEnterCinemaMode: () => void;
  activePlaylist?: PlaylistDetail | null;
  onAddTrackToPlaylist?: (playlistId: number, track: Track) => Promise<void>;
}

export const ContextPanel: React.FC<ContextPanelProps> = ({
  isOpen,
  activeTab,
  onTabChange,
  onClose,
  currentTrack,
  isPlaying,
  currentTime,
  lyrics,
  lyricsLoading,
  trackDetails,
  trackDetailsLoading,
  onOpenAlbum,
  onSeek,
  queue,
  onPlayTrack,
  onRemoveFromQueue,
  onReorderQueue,
  onClearQueue,
  onGenerateRadioMix,
  onEnterCinemaMode,
  activePlaylist,
  onAddTrackToPlaylist,
}) => {
  const activeLineRef = useRef<HTMLButtonElement | null>(null);
  const lyricsContainerRef = useRef<HTMLDivElement | null>(null);
  const targetScrollTopRef = useRef<number | null>(null);
  const scrollRafRef = useRef<number | null>(null);
  const userScrollUntilRef = useRef<number>(0);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [bioExpanded, setBioExpanded] = useState(false);
  const [addSearchQuery, setAddSearchQuery] = useState('');
  const [addSearchResults, setAddSearchResults] = useState<Track[]>([]);
  const [addSearchLoading, setAddSearchLoading] = useState(false);
  const [addingVideoId, setAddingVideoId] = useState<string | null>(null);

  useEffect(() => {
    if (activeTab !== 'add') return;
    const trimmed = addSearchQuery.trim();
    if (!trimmed) {
      setAddSearchResults([]);
      setAddSearchLoading(false);
      return;
    }
    setAddSearchLoading(true);
    let cancelled = false;
    const timer = setTimeout(() => {
      api
        .searchSongs(trimmed, 20)
        .then((res) => {
          if (!cancelled) setAddSearchResults(res.results);
        })
        .catch(() => {
          if (!cancelled) setAddSearchResults([]);
        })
        .finally(() => {
          if (!cancelled) setAddSearchLoading(false);
        });
    }, 320);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [activeTab, addSearchQuery]);

  useEffect(() => {
    setBioExpanded(false);
  }, [currentTrack?.videoId]);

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
    if (activeTab !== 'lyrics') return;
    const container = lyricsContainerRef.current;
    const el = activeLineRef.current;
    if (!container || !el) return;
    if (Date.now() < userScrollUntilRef.current) return;

    const maxScroll = Math.max(0, container.scrollHeight - container.clientHeight);
    const desired = el.offsetTop - container.clientHeight * 0.42 + el.offsetHeight / 2;
    targetScrollTopRef.current = Math.min(maxScroll, Math.max(0, desired));

    if (scrollRafRef.current !== null) return;

    let lastTime = performance.now();
    const animateScroll = (now: number) => {
      const c = lyricsContainerRef.current;
      const target = targetScrollTopRef.current;
      if (!c || target === null || Date.now() < userScrollUntilRef.current) {
        scrollRafRef.current = null;
        return;
      }

      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      const diff = target - c.scrollTop;
      if (Math.abs(diff) < 0.6) {
        c.scrollTop = target;
        targetScrollTopRef.current = null;
        scrollRafRef.current = null;
        return;
      }

      const factor = 1 - Math.exp(-6.5 * dt);
      c.scrollTop += diff * factor;
      scrollRafRef.current = requestAnimationFrame(animateScroll);
    };

    scrollRafRef.current = requestAnimationFrame(animateScroll);
  }, [activeLineIndex, activeTab]);

  useEffect(() => {
    return () => {
      if (scrollRafRef.current !== null) {
        cancelAnimationFrame(scrollRafRef.current);
      }
    };
  }, []);

  if (!isOpen) return null;

  const nextTrackItem = queue[0] || trackDetails?.nextSuggestion || null;
  const artistBio = trackDetails?.aboutArtist;

  const panelBody = (
    <div className="angled-right-wrapper h-full w-[min(340px,92vw)] lg:w-full">
      <aside className="angled-right-card hud-text-shadow flex h-full w-full flex-col rounded-2xl overflow-hidden">
        {/* Tabs Header */}
        <div className="flex items-center justify-between border-b border-white/[0.08] px-3 py-2.5">
          <div className="flex items-center gap-0.5 rounded-xl bg-white/[0.04] p-1 border border-white/[0.06]">
            <button
              type="button"
              onClick={() => onTabChange('details')}
              className={`flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium transition cursor-pointer ${
                activeTab === 'details'
                  ? 'bg-white/[0.12] text-[#FAFAFA] shadow-sm'
                  : 'text-[#A1A1AA] hover:text-white'
              }`}
            >
              <Info className="h-3.5 w-3.5" />
              <span>Info</span>
            </button>
            <button
              type="button"
              onClick={() => onTabChange('lyrics')}
              className={`flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium transition cursor-pointer ${
                activeTab === 'lyrics'
                  ? 'bg-white/[0.12] text-[#FAFAFA] shadow-sm'
                  : 'text-[#A1A1AA] hover:text-white'
              }`}
            >
              <Mic2 className="h-3.5 w-3.5" />
              <span>Lyrics</span>
            </button>
            <button
              type="button"
              onClick={() => onTabChange('queue')}
              className={`flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium transition cursor-pointer ${
                activeTab === 'queue'
                  ? 'bg-white/[0.12] text-[#FAFAFA] shadow-sm'
                  : 'text-[#A1A1AA] hover:text-white'
              }`}
            >
              <ListMusic className="h-3.5 w-3.5" />
              <span>Queue</span>
              {queue.length > 0 && (
                <span className="font-mono-tabular rounded-full bg-white/[0.1] px-1.5 py-0.2 text-[10px]">
                  {queue.length}
                </span>
              )}
            </button>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[#A1A1AA] hover:bg-white/[0.08] hover:text-white transition cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Tab Content */}
        {activeTab === 'details' ? (
          <div className="flex-1 min-h-0 overflow-y-auto p-3.5 space-y-3.5">
            {!currentTrack ? (
              <div className="flex h-full flex-col items-center justify-center text-center px-4">
                <Info className="h-8 w-8 text-[#A1A1AA]/40 mb-3" />
                <p className="text-sm font-medium text-[#FAFAFA]">No track selected</p>
                <p className="mt-1 text-xs text-[#A1A1AA]">
                  Play a song and click its cover art to inspect artist info, credits, and queue.
                </p>
              </div>
            ) : (
              <>
                {/* Active Song Artwork & Title */}
                <div className="rounded-2xl bg-white/[0.04] border border-white/[0.08] p-3 space-y-3">
                  <div className="aspect-square w-full overflow-hidden rounded-xl bg-zinc-900 shadow-lg">
                    <ArtworkImage
                      src={currentTrack.thumbnail}
                      videoId={currentTrack.videoId}
                      alt={currentTrack.title}
                      loading="eager"
                      className="h-full w-full object-cover"
                    />
                  </div>
                  <div className="min-w-0">
                    <button
                      type="button"
                      onClick={() => onOpenAlbum(currentTrack)}
                      title="Open album"
                      className="block max-w-full truncate text-left text-base font-bold text-[#FAFAFA] hover:underline cursor-pointer"
                    >
                      {currentTrack.title}
                    </button>
                    <p className="truncate text-xs text-[#A1A1AA] mt-0.5">
                      {currentTrack.artist}
                    </p>
                  </div>
                </div>

                {/* 1. About the artist */}
                <div className="overflow-hidden rounded-2xl bg-white/[0.04] border border-white/[0.08]">
                  {trackDetailsLoading ? (
                    <div className="p-4 space-y-2.5">
                      <div className="text-xs font-bold text-[#FAFAFA]">About the artist</div>
                      <div className="skeleton-shimmer h-32 w-full rounded-xl" />
                      <div className="skeleton-shimmer h-4 w-2/3 rounded" />
                      <div className="skeleton-shimmer h-12 w-full rounded" />
                    </div>
                  ) : (
                    <>
                      {artistBio?.thumbnail ? (
                        <div className="relative h-40 w-full overflow-hidden bg-zinc-900">
                          <img
                            src={artistBio.thumbnail}
                            alt={artistBio.name}
                            referrerPolicy="no-referrer"
                            className="h-full w-full object-cover"
                          />
                          <div className="absolute inset-0 bg-gradient-to-t from-[#0f0f16] via-black/30 to-black/50" />
                          <span className="absolute left-3.5 top-3 text-xs font-bold text-white">
                            About the artist
                          </span>
                        </div>
                      ) : (
                        <div className="flex items-center justify-between px-3.5 pt-3.5">
                          <span className="text-xs font-bold text-[#FAFAFA]">
                            About the artist
                          </span>
                          <User className="h-4 w-4 text-[#A1A1AA]" />
                        </div>
                      )}

                      <div className="p-3.5 space-y-1.5">
                        <div className="text-sm font-bold text-[#FAFAFA]">
                          {artistBio?.name || currentTrack.artist}
                        </div>
                        {(artistBio?.subscribers || artistBio?.views) && (
                          <div className="text-[11px] font-medium text-[#A1A1AA]">
                            {[
                              artistBio.subscribers
                                ? `${artistBio.subscribers} subscribers`
                                : '',
                              artistBio.views || '',
                            ]
                              .filter(Boolean)
                              .join(' • ')}
                          </div>
                        )}
                        {artistBio?.description ? (
                          <div className="pt-1">
                            <p
                              className={`text-xs leading-relaxed text-[#A1A1AA] ${
                                bioExpanded ? '' : 'line-clamp-4'
                              }`}
                            >
                              {artistBio.description}
                            </p>
                            {artistBio.description.length > 180 && (
                              <button
                                type="button"
                                onClick={() => setBioExpanded((v) => !v)}
                                className="mt-1.5 text-[11px] font-semibold text-[#FAFAFA] hover:underline cursor-pointer"
                              >
                                {bioExpanded ? 'Show less' : 'Show more'}
                              </button>
                            )}
                          </div>
                        ) : (
                          <p className="text-xs text-[#A1A1AA]/75 pt-0.5">
                            Streaming artist on YouTube Music.
                          </p>
                        )}
                      </div>
                    </>
                  )}
                </div>

                {/* 2. Credits */}
                <div className="rounded-2xl bg-white/[0.04] border border-white/[0.08] p-3.5 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-[#FAFAFA]">Credits</span>
                  </div>

                  {trackDetailsLoading ? (
                    <div className="space-y-2">
                      <div className="skeleton-shimmer h-8 w-full rounded-lg" />
                      <div className="skeleton-shimmer h-8 w-4/5 rounded-lg" />
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {(trackDetails?.credits?.length
                        ? trackDetails.credits
                        : [{ name: currentTrack.artist, role: 'Main Artist' }]
                      ).map((credit, idx) => (
                        <div
                          key={`${credit.role}-${credit.name}-${idx}`}
                          className="flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            {credit.role === 'Album' ? (
                              <button
                                type="button"
                                onClick={() =>
                                  onOpenAlbum({
                                    ...currentTrack,
                                    album: trackDetails?.album || currentTrack.album,
                                    albumId: trackDetails?.albumId || currentTrack.albumId,
                                  })
                                }
                                className="block max-w-full truncate text-left text-xs font-semibold text-[#FAFAFA] hover:underline cursor-pointer"
                              >
                                {credit.name}
                              </button>
                            ) : (
                              <div className="truncate text-xs font-semibold text-[#FAFAFA]">
                                {credit.name}
                              </div>
                            )}
                            <div className="text-[11px] text-[#A1A1AA]">{credit.role}</div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* 3. Next in queue */}
                <div className="rounded-2xl bg-white/[0.04] border border-white/[0.08] p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-[#FAFAFA]">Next in queue</span>
                    <button
                      type="button"
                      onClick={() => onTabChange('queue')}
                      className="text-[11px] font-semibold text-[#A1A1AA] hover:text-white hover:underline transition cursor-pointer"
                    >
                      Open queue
                    </button>
                  </div>

                  {nextTrackItem ? (
                    <div
                      onClick={() =>
                        onPlayTrack(
                          nextTrackItem,
                          queue.length > 0 ? queue.slice(1) : undefined
                        )
                      }
                      className="group flex items-center gap-2.5 rounded-xl p-1.5 -mx-1.5 hover:bg-white/[0.06] transition cursor-pointer"
                    >
                      <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-lg bg-zinc-900">
                        <ArtworkImage
                          src={nextTrackItem.thumbnail}
                          videoId={nextTrackItem.videoId}
                          alt={nextTrackItem.title}
                          className="h-full w-full object-cover"
                        />
                        <div className="absolute inset-0 flex items-center justify-center bg-black/50 opacity-0 group-hover:opacity-100 transition">
                          <Play className="h-3.5 w-3.5 fill-white text-white ml-0.5" />
                        </div>
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-xs font-semibold text-[#FAFAFA]">
                          {nextTrackItem.title}
                        </div>
                        <div className="truncate text-[11px] text-[#A1A1AA]">
                          {nextTrackItem.artist}
                        </div>
                      </div>
                    </div>
                  ) : (
                    <p className="text-xs text-[#A1A1AA]">
                      Queue is empty. Add songs to see what plays next.
                    </p>
                  )}
                </div>
              </>
            )}
          </div>
        ) : activeTab === 'lyrics' ? (
          <div className="flex flex-1 min-h-0 flex-col">
            {currentTrack && (lyrics?.synced || lyrics?.plainLyrics) && (
              <div className="shrink-0 flex items-center justify-between gap-2 px-4 py-2.5 border-b border-white/[0.06]">
                <div className="min-w-0 flex-1">
                  <div className="truncate text-xs font-semibold text-[#FAFAFA]">
                    {currentTrack.title}
                  </div>
                  <div className="truncate text-[11px] text-[#A1A1AA]">
                    {currentTrack.artist} • {lyrics?.synced ? 'Synced' : 'Plain'}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onEnterCinemaMode}
                  title="Open Full Lyrics in Cinema Mode"
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-white/[0.08] border border-white/[0.12] px-2.5 py-1.5 text-[11px] font-medium text-[#FAFAFA] hover:bg-white/[0.16] transition cursor-pointer"
                >
                  <Maximize2 className="h-3 w-3" />
                  <span>Full Lyric</span>
                </button>
              </div>
            )}

            <div
              ref={lyricsContainerRef}
              onWheel={() => {
                userScrollUntilRef.current = Date.now() + 2500;
              }}
              onTouchMove={() => {
                userScrollUntilRef.current = Date.now() + 2500;
              }}
              style={{
                maskImage:
                  'linear-gradient(to bottom, transparent 0%, black 10%, black 88%, transparent 100%)',
                WebkitMaskImage:
                  'linear-gradient(to bottom, transparent 0%, black 10%, black 88%, transparent 100%)',
              }}
              className="relative flex-1 min-h-0 overflow-y-auto px-4"
            >
              {!currentTrack ? (
                <div className="flex h-full flex-col items-center justify-center text-center px-4">
                  <Mic2 className="h-8 w-8 text-[#A1A1AA]/40 mb-3" />
                  <p className="text-sm font-medium text-[#FAFAFA]">No track playing</p>
                  <p className="mt-1 text-xs text-[#A1A1AA]">
                    Play any song to fetch real-time synced lyrics from LRCLIB.
                  </p>
                </div>
              ) : lyricsLoading ? (
                <div className="space-y-3.5 py-6">
                  {Array.from({ length: 10 }).map((_, idx) => (
                    <div
                      key={idx}
                      className="skeleton-shimmer h-5 rounded-lg"
                      style={{ width: `${55 + ((idx * 17) % 40)}%` }}
                    />
                  ))}
                </div>
              ) : lyrics?.synced && lyrics.lines.length > 0 ? (
                <div className="py-[28vh] space-y-1.5">
                  {lyrics.lines.map((line, index) => {
                    const isActive = index === activeLineIndex;
                    const isPast = activeLineIndex !== -1 && index < activeLineIndex;

                    return (
                      <button
                        key={`${line.time}-${index}`}
                        ref={isActive ? activeLineRef : undefined}
                        type="button"
                        onClick={() => {
                          userScrollUntilRef.current = 0;
                          onSeek(line.time);
                        }}
                        className={`group flex w-full items-start rounded-lg px-2 py-2 text-left cursor-pointer will-change-transform transition-[transform,opacity,color,filter] duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] origin-left ${
                          isActive
                            ? 'text-white opacity-100 scale-[1.06] translate-x-1 blur-0'
                            : isPast
                            ? 'text-white opacity-30 scale-100 translate-x-0 blur-[0.3px] hover:opacity-75 hover:blur-0'
                            : 'text-white opacity-50 scale-100 translate-x-0 blur-0 hover:opacity-90'
                        }`}
                      >
                        <span className="text-[16px] font-bold leading-relaxed tracking-tight pr-3">
                          {line.text}
                        </span>
                      </button>
                    );
                  })}
                </div>
              ) : lyrics?.plainLyrics ? (
                <div className="space-y-2 py-6">
                  <div className="mb-3 pb-2 border-b border-white/[0.06] text-[11px] text-[#A1A1AA]">
                    Unsynced lyrics • LRCLIB
                  </div>
                  <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed text-zinc-300">
                    {lyrics.plainLyrics}
                  </pre>
                </div>
              ) : (
                <div className="flex h-full flex-col items-center justify-center text-center px-4">
                  <Mic2 className="h-8 w-8 text-[#A1A1AA]/40 mb-3" />
                  <p className="text-sm font-medium text-[#FAFAFA]">Lyrics unavailable</p>
                  <p className="mt-1 text-xs text-[#A1A1AA]">
                    No synced or plain lyrics were found on LRCLIB for &ldquo;{currentTrack.title}&rdquo;.
                  </p>
                </div>
              )}
            </div>
          </div>
        ) : activeTab === 'add' ? (
          <div className="flex flex-1 flex-col min-h-0">
            <div className="shrink-0 border-b border-white/[0.08] p-3.5 space-y-2.5">
              <div className="min-w-0">
                <div className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#A1A1AA]">
                  Add to playlist
                </div>
                <div className="truncate text-xs font-bold text-[#FAFAFA]">
                  {activePlaylist ? activePlaylist.name : 'Select a playlist'}
                </div>
              </div>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#A1A1AA]" />
                <input
                  type="text"
                  value={addSearchQuery}
                  onChange={(e) => setAddSearchQuery(e.target.value)}
                  placeholder="Search songs to add..."
                  autoFocus
                  className="w-full rounded-xl bg-white/[0.06] border border-white/[0.1] pl-8 pr-8 py-1.5 text-xs text-[#FAFAFA] placeholder-[#A1A1AA]/70 focus:outline-none focus:border-white/35"
                />
                {addSearchQuery && (
                  <button
                    type="button"
                    onClick={() => setAddSearchQuery('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#A1A1AA] hover:text-white cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-1">
              {!activePlaylist ? (
                <div className="flex h-full flex-col items-center justify-center text-center px-4">
                  <ListMusic className="h-8 w-8 text-[#A1A1AA]/40 mb-2" />
                  <p className="text-xs text-[#A1A1AA]">
                    Open a playlist first, then click Add to search songs.
                  </p>
                </div>
              ) : addSearchLoading ? (
                <div className="flex h-40 items-center justify-center gap-2 text-xs text-[#A1A1AA]">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Searching...</span>
                </div>
              ) : !addSearchQuery.trim() ? (
                <div className="flex h-48 flex-col items-center justify-center text-center px-4">
                  <Search className="h-7 w-7 text-[#A1A1AA]/35 mb-2" />
                  <p className="text-xs font-medium text-[#FAFAFA]">Find songs for your playlist</p>
                  <p className="mt-1 text-[11px] text-[#A1A1AA]">
                    Type a song title or artist above to add tracks with one click.
                  </p>
                </div>
              ) : addSearchResults.length === 0 ? (
                <div className="flex h-40 items-center justify-center text-xs text-[#A1A1AA]">
                  No matching songs found.
                </div>
              ) : (
                addSearchResults.map((track) => {
                  const alreadyInPlaylist = activePlaylist.tracks.some(
                    (t) => t.videoId === track.videoId
                  );
                  const isAdding = addingVideoId === track.videoId;
                  return (
                    <div
                      key={track.videoId}
                      className="group flex items-center gap-2.5 rounded-xl p-1.5 hover:bg-white/[0.06] transition"
                    >
                      <div
                        onClick={() => onPlayTrack(track)}
                        className="relative h-10 w-10 shrink-0 overflow-hidden rounded-lg bg-zinc-900 cursor-pointer"
                      >
                        <ArtworkImage
                          src={track.thumbnail}
                          videoId={track.videoId}
                          alt={track.title}
                          className="h-full w-full object-cover"
                        />
                      </div>
                      <div
                        onClick={() => onPlayTrack(track)}
                        className="min-w-0 flex-1 cursor-pointer"
                      >
                        <div className="truncate text-xs font-semibold text-[#FAFAFA]">
                          {track.title}
                        </div>
                        <div className="truncate text-[11px] text-[#A1A1AA]">
                          {track.artist}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={alreadyInPlaylist || isAdding || !onAddTrackToPlaylist}
                        onClick={async () => {
                          if (!onAddTrackToPlaylist || !activePlaylist) return;
                          setAddingVideoId(track.videoId);
                          try {
                            await onAddTrackToPlaylist(activePlaylist.id, track);
                          } finally {
                            setAddingVideoId(null);
                          }
                        }}
                        title={alreadyInPlaylist ? 'Already in playlist' : 'Add to playlist'}
                        className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border transition cursor-pointer ${
                          alreadyInPlaylist
                            ? 'bg-emerald-500/20 border-emerald-400/40 text-emerald-300 cursor-default'
                            : 'bg-white/[0.06] border-white/[0.15] text-[#FAFAFA] hover:bg-white/[0.16]'
                        }`}
                      >
                        {isAdding ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : alreadyInPlaylist ? (
                          <Check className="h-3.5 w-3.5" />
                        ) : (
                          <Plus className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        ) : (
          <div className="flex flex-1 flex-col min-h-0">
            {/* Now Playing */}
            {currentTrack && (
              <div className="border-b border-white/[0.08] p-3.5">
                <div className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#A1A1AA] mb-2">
                  Now Playing
                </div>
                <div className="flex items-center gap-3 rounded-xl bg-white/[0.07] border border-white/[0.1] p-2.5">
                  <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-lg bg-zinc-900">
                    <ArtworkImage
                      src={currentTrack.thumbnail}
                      videoId={currentTrack.videoId}
                      alt={currentTrack.title}
                      loading="eager"
                      className="h-full w-full object-cover"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-xs font-semibold text-[#FAFAFA]">
                      {currentTrack.title}
                    </div>
                    <div className="truncate text-[11px] text-[#A1A1AA]">
                      {currentTrack.artist}
                    </div>
                  </div>
                  {isPlaying && (
                    <div className="flex items-end gap-[2.5px] h-3.5 pr-1">
                      <span className="h-3 w-[2.5px] rounded-full bg-emerald-400 eq-bar-1" />
                      <span className="h-3 w-[2.5px] rounded-full bg-emerald-400 eq-bar-2" />
                      <span className="h-3 w-[2.5px] rounded-full bg-emerald-400 eq-bar-3" />
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Queue Header */}
            <div className="flex items-center justify-between px-3.5 pt-3 pb-2">
              <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#A1A1AA]">
                Up Next ({queue.length})
              </span>
              <div className="flex items-center gap-2">
                {currentTrack && onGenerateRadioMix && (
                  <button
                    type="button"
                    onClick={onGenerateRadioMix}
                    title="Generate a cohesive Radio Mix from current song"
                    className="inline-flex items-center gap-1 rounded-md bg-white/[0.06] border border-white/[0.1] px-2 py-0.5 text-[10px] font-medium text-amber-300 hover:bg-white/[0.12] transition cursor-pointer"
                  >
                    <Sparkles className="h-2.5 w-2.5" />
                    <span>Smart Mix</span>
                  </button>
                )}
                {queue.length > 0 && (
                  <button
                    type="button"
                    onClick={onClearQueue}
                    className="text-[11px] text-[#A1A1AA] hover:text-white transition cursor-pointer"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>

            {/* Reorderable Queue List */}
            <div className="flex-1 overflow-y-auto px-2.5 pb-4 space-y-1">
              {queue.length === 0 ? (
                <div className="py-12 text-center px-4">
                  <p className="text-xs text-[#A1A1AA]">
                    Your Up Next queue is empty. Add songs from any shelf or search result.
                  </p>
                </div>
              ) : (
                queue.map((track, idx) => (
                  <div
                    key={`${track.videoId}-${idx}`}
                    draggable
                    onDragStart={() => setDragIndex(idx)}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={() => {
                      if (dragIndex !== null && dragIndex !== idx) {
                        onReorderQueue(dragIndex, idx);
                      }
                      setDragIndex(null);
                    }}
                    onDragEnd={() => setDragIndex(null)}
                    className={`group flex items-center gap-2 rounded-xl px-2 py-2 transition border ${
                      dragIndex === idx
                        ? 'bg-white/[0.1] border-white/25 opacity-60'
                        : 'border-transparent hover:bg-white/[0.05] hover:border-white/[0.06]'
                    }`}
                  >
                    <GripVertical className="h-3.5 w-3.5 shrink-0 text-zinc-600 group-hover:text-[#A1A1AA] cursor-grab" />
                    <div
                      onClick={() => onPlayTrack(track, queue.slice(idx + 1))}
                      className="relative h-9 w-9 shrink-0 overflow-hidden rounded-lg bg-zinc-900 cursor-pointer"
                    >
                      <ArtworkImage
                        src={track.thumbnail}
                        videoId={track.videoId}
                        alt={track.title}
                        className="h-full w-full object-cover"
                      />
                      <div className="absolute inset-0 flex items-center justify-center bg-black/50 opacity-0 group-hover:opacity-100 transition">
                        <Play className="h-3.5 w-3.5 fill-white text-white" />
                      </div>
                    </div>
                    <div
                      onClick={() => onPlayTrack(track, queue.slice(idx + 1))}
                      className="min-w-0 flex-1 cursor-pointer"
                    >
                      <div className="truncate text-xs font-medium text-[#FAFAFA]">
                        {track.title}
                      </div>
                      <div className="truncate text-[11px] text-[#A1A1AA]">
                        {track.artist}
                      </div>
                    </div>
                    <div className="flex items-center gap-0.5 opacity-100 lg:opacity-0 lg:group-hover:opacity-100 transition">
                      {idx > 0 && (
                        <button
                          type="button"
                          title="Move up"
                          onClick={() => onReorderQueue(idx, idx - 1)}
                          className="rounded p-1 text-[#A1A1AA] hover:text-white hover:bg-white/[0.08] cursor-pointer"
                        >
                          <ArrowUp className="h-3 w-3" />
                        </button>
                      )}
                      {idx < queue.length - 1 && (
                        <button
                          type="button"
                          title="Move down"
                          onClick={() => onReorderQueue(idx, idx + 1)}
                          className="rounded p-1 text-[#A1A1AA] hover:text-white hover:bg-white/[0.08] cursor-pointer"
                        >
                          <ArrowDown className="h-3 w-3" />
                        </button>
                      )}
                      <button
                        type="button"
                        title="Remove from queue"
                        onClick={() => onRemoveFromQueue(idx)}
                        className="rounded p-1 text-[#A1A1AA] hover:text-rose-400 hover:bg-white/[0.08] cursor-pointer"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </aside>
    </div>
  );

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/65 backdrop-blur-sm p-2.5 sm:p-3 lg:static lg:inset-auto lg:z-auto lg:block lg:bg-transparent lg:backdrop-blur-none lg:p-0 h-full w-full"
      onClick={onClose}
    >
      <div className="h-full lg:w-full" onClick={(e) => e.stopPropagation()}>
        {panelBody}
      </div>
    </div>
  );
};
