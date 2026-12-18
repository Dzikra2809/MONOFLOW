import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Compass,
  Disc3,
  Flame,
  Heart,
  History,
  Library,
  ListEnd,
  ListMusic,
  LogIn,
  LogOut,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Shuffle,
  Sparkles,
  Trash2,
  User,
} from 'lucide-react';
import type {
  AlbumView,
  AuthStatus,
  HomeFeed,
  NavView,
  PlaylistDetail,
  PlaylistSummary,
  Track,
} from '../types/music';
import { api } from '../api/client';
import { ArtworkImage } from './ArtworkImage';
import { TrackCard } from './TrackCard';
import { TrackRow } from './TrackRow';
import { PlaylistDropdown } from './PlaylistMenu';

interface MainContentProps {
  activeView: NavView;
  homeFeed: HomeFeed | null;
  homeLoading: boolean;
  searchResults: Track[];
  searchLoading: boolean;
  likedSongs: Track[];
  likedIds: Set<string>;
  historyTracks: Track[];
  historySynced: boolean;
  isYtmAuthenticated: boolean;
  playlists: PlaylistSummary[];
  activePlaylist: PlaylistDetail | null;
  playlistLoading: boolean;
  activeAlbum: AlbumView | null;
  albumLoading: boolean;
  currentTrack: Track | null;
  isPlaying: boolean;
  onPlayTrack: (track: Track, queueTracks?: Track[]) => void;
  onTogglePlay: () => void;
  onAddToQueue: (track: Track) => void;
  onToggleLike: (track: Track) => void;
  onAddToPlaylist: (playlistId: number, track: Track) => Promise<void>;
  onRemoveTrackFromPlaylist: (playlistId: number, trackRef: number | string) => Promise<void>;
  onReorderPlaylistTracks: (playlistId: number, trackIds: number[]) => Promise<void>;
  onCreatePlaylistClick: () => void;
  onEditPlaylistClick: (playlist: PlaylistDetail) => void;
  onDeletePlaylist: (playlistId: number) => void;
  onClearHistory: () => void;
  onSyncYtmLikes: () => void;
  onSyncYtmPlaylists: () => void;
  onSyncSinglePlaylistYtm: (playlistId: number) => void;
  onOpenYtmLogin: () => void;
  onLogoutYtm: () => void;
  onNavigate: (view: NavView) => void;
  authStatus: AuthStatus;
  onOpenAddSongsToPlaylist?: () => void;
}

const EXPLORE_GENRES = [
  'Electronic',
  'Lo-Fi Beats',
  'Synthwave',
  'Indie Pop',
  'Jazz',
  'Hip-Hop',
  'R&B Soul',
  'Ambient',
  'Acoustic',
  'Alternative Rock',
];

const HorizontalCarousel: React.FC<{
  title: string;
  subtitle?: string;
  tracks: Track[];
  currentTrack: Track | null;
  isPlaying: boolean;
  likedIds: Set<string>;
  playlists: PlaylistSummary[];
  onPlayTrack: (track: Track, queueTracks?: Track[]) => void;
  onTogglePlay: () => void;
  onAddToQueue: (track: Track) => void;
  onToggleLike: (track: Track) => void;
  onAddToPlaylist: (playlistId: number, track: Track) => Promise<void>;
  onCreatePlaylistClick: () => void;
}> = ({
  title,
  subtitle,
  tracks,
  currentTrack,
  isPlaying,
  likedIds,
  playlists,
  onPlayTrack,
  onTogglePlay,
  onAddToQueue,
  onToggleLike,
  onAddToPlaylist,
  onCreatePlaylistClick,
}) => {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const cardsMetaRef = useRef<Array<{ el: HTMLElement; center: number }>>([]);
  const viewportWidthRef = useRef<number>(0);
  const smoothScrollXRef = useRef<number>(0);
  const rafRef = useRef<number | null>(null);
  const btnAnimRef = useRef<number | null>(null);

  const measureLayout = useCallback(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    viewportWidthRef.current = scroller.clientWidth;
    const nodes = Array.from(
      scroller.querySelectorAll<HTMLElement>('[data-curve-card]')
    );
    cardsMetaRef.current = nodes.map((el) => ({
      el,
      center: el.offsetLeft + el.offsetWidth / 2,
    }));
  }, []);

  const applyCurveAt = useCallback((scrollX: number) => {
    const viewportW = viewportWidthRef.current;
    if (viewportW <= 0) return;

    const viewCenter = viewportW / 2;
    const halfSpan = Math.max(240, viewportW * 0.54);
    const curveStrength = viewportW < 560 ? 0.55 : 1;
    const items = cardsMetaRef.current;

    for (let i = 0; i < items.length; i++) {
      const { el, center } = items[i];
      const raw = (center - scrollX - viewCenter) / halfSpan;
      if (raw < -1.8 || raw > 1.8) {
        continue;
      }
      const norm = Math.max(-1.25, Math.min(1.25, raw));
      const absNorm = Math.abs(norm);

      // Smooth cosine/parabolic arch without abrupt clamping kinks
      const archY = (norm * norm * 16 - 4) * curveStrength;
      const rotY = -norm * 16 * curveStrength;
      const rotZ = norm * 3.2 * curveStrength;
      const scale = 1.02 - absNorm * 0.065 * curveStrength;
      const opacity = Math.max(0.68, 1 - Math.max(0, absNorm - 0.7) * 0.55);

      el.style.transform = `perspective(1000px) translate3d(0, ${archY.toFixed(
        2
      )}px, 0) rotateY(${rotY.toFixed(2)}deg) rotateZ(${rotZ.toFixed(
        2
      )}deg) scale(${scale.toFixed(4)})`;
      el.style.opacity = opacity.toFixed(3);
    }
  }, []);

  const startCurveLoop = useCallback(() => {
    if (rafRef.current !== null) return;
    let lastTime = performance.now();

    const tick = (now: number) => {
      const scroller = scrollerRef.current;
      if (!scroller) {
        rafRef.current = null;
        return;
      }
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      const target = scroller.scrollLeft;
      const diff = target - smoothScrollXRef.current;

      if (Math.abs(diff) < 0.25) {
        smoothScrollXRef.current = target;
        applyCurveAt(target);
        rafRef.current = null;
        return;
      }

      const factor = 1 - Math.exp(-16 * dt);
      smoothScrollXRef.current += diff * factor;
      applyCurveAt(smoothScrollXRef.current);
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
  }, [applyCurveAt]);

  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;

    measureLayout();
    smoothScrollXRef.current = scroller.scrollLeft;
    applyCurveAt(smoothScrollXRef.current);

    const ro = new ResizeObserver(() => {
      measureLayout();
      if (scrollerRef.current) {
        smoothScrollXRef.current = scrollerRef.current.scrollLeft;
        applyCurveAt(smoothScrollXRef.current);
      }
    });
    ro.observe(scroller);

    return () => {
      ro.disconnect();
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      if (btnAnimRef.current !== null) cancelAnimationFrame(btnAnimRef.current);
    };
  }, [tracks, measureLayout, applyCurveAt]);

  const scrollBy = (offset: number) => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    if (btnAnimRef.current !== null) {
      cancelAnimationFrame(btnAnimRef.current);
    }

    const startX = scroller.scrollLeft;
    const maxScroll = Math.max(0, scroller.scrollWidth - scroller.clientWidth);
    const targetX = Math.min(maxScroll, Math.max(0, startX + offset));
    const delta = targetX - startX;
    if (Math.abs(delta) < 1) return;

    const duration = 560;
    const startTime = performance.now();

    const step = (now: number) => {
      const t = Math.min(1, (now - startTime) / duration);
      // Quintic ease-out for silky glide
      const eased = 1 - Math.pow(1 - t, 4);
      scroller.scrollLeft = startX + delta * eased;
      if (t < 1) {
        btnAnimRef.current = requestAnimationFrame(step);
      } else {
        btnAnimRef.current = null;
      }
    };

    btnAnimRef.current = requestAnimationFrame(step);
  };

  if (!tracks.length) return null;

  return (
    <section className="space-y-2">
      <div className="flex items-end justify-between">
        <div>
          <h2 className="text-lg font-bold tracking-tight text-[#FAFAFA]">{title}</h2>
          {subtitle && <p className="text-xs text-[#A1A1AA] mt-0.5">{subtitle}</p>}
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => scrollBy(-440)}
            className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-white/[0.05] border border-white/[0.09] text-[#A1A1AA] hover:text-white hover:bg-white/[0.12] transition cursor-pointer"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => scrollBy(440)}
            className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-white/[0.05] border border-white/[0.09] text-[#A1A1AA] hover:text-white hover:bg-white/[0.12] transition cursor-pointer"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div
        ref={scrollerRef}
        onScroll={startCurveLoop}
        style={{
          maskImage:
            'linear-gradient(to right, transparent 0%, black 2.5%, black 97.5%, transparent 100%)',
          WebkitMaskImage:
            'linear-gradient(to right, transparent 0%, black 2.5%, black 97.5%, transparent 100%)',
        }}
        className="no-scrollbar flex gap-3 sm:gap-4 overflow-x-auto px-2 sm:px-3 py-4 sm:py-5"
      >
        {tracks.map((track, idx) => (
          <div
            key={`${track.videoId}-${idx}`}
            data-curve-card
            className="w-[152px] sm:w-[186px] shrink-0 will-change-[transform,opacity] origin-center [backface-visibility:hidden]"
          >
            <TrackCard
              track={track}
              isActive={currentTrack?.videoId === track.videoId}
              isPlaying={isPlaying}
              isLiked={likedIds.has(track.videoId)}
              playlists={playlists}
              onPlay={(t) =>
                onPlayTrack(
                  t,
                  title.toLowerCase().includes('song mixes')
                    ? undefined
                    : tracks.slice(idx + 1)
                )
              }
              onTogglePlay={onTogglePlay}
              onAddToQueue={onAddToQueue}
              onToggleLike={onToggleLike}
              onAddToPlaylist={onAddToPlaylist}
              onCreatePlaylistClick={onCreatePlaylistClick}
            />
          </div>
        ))}
      </div>
    </section>
  );
};

export const MainContent: React.FC<MainContentProps> = ({
  activeView,
  homeFeed,
  homeLoading,
  searchResults,
  searchLoading,
  likedSongs,
  likedIds,
  historyTracks,
  historySynced,
  isYtmAuthenticated,
  playlists,
  activePlaylist,
  playlistLoading,
  activeAlbum,
  albumLoading,
  currentTrack,
  isPlaying,
  onPlayTrack,
  onTogglePlay,
  onAddToQueue,
  onToggleLike,
  onAddToPlaylist,
  onRemoveTrackFromPlaylist,
  onReorderPlaylistTracks,
  onCreatePlaylistClick,
  onEditPlaylistClick,
  onDeletePlaylist,
  onClearHistory,
  onSyncYtmLikes,
  onSyncYtmPlaylists,
  onSyncSinglePlaylistYtm,
  onOpenYtmLogin,
  onLogoutYtm,
  onNavigate,
  authStatus,
  onOpenAddSongsToPlaylist,
}) => {
  const [selectedGenre, setSelectedGenre] = useState(EXPLORE_GENRES[0]);
  const [genreTracks, setGenreTracks] = useState<Track[]>([]);
  const [genreLoading, setGenreLoading] = useState(false);

  useEffect(() => {
    if (activeView.type !== 'explore') return;
    let cancelled = false;
    setGenreLoading(true);
    api
      .searchSongs(selectedGenre, 18)
      .then((res) => {
        if (!cancelled) setGenreTracks(res.results);
      })
      .catch(() => {
        if (!cancelled) setGenreTracks([]);
      })
      .finally(() => {
        if (!cancelled) setGenreLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeView.type, selectedGenre]);

  const playShuffled = (tracks: Track[]) => {
    if (!tracks.length) return;
    const copy = [...tracks];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    onPlayTrack(copy[0], copy.slice(1));
  };

  // --- SEARCH VIEW ---
  if (activeView.type === 'search') {
    return (
      <div className="space-y-6 pb-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#A1A1AA]">
              YouTube Music Search
            </p>
            <h1 className="text-2xl font-bold tracking-tight text-[#FAFAFA] mt-1">
              Results for &ldquo;{activeView.query}&rdquo;
            </h1>
          </div>
          {searchResults.length > 0 && (
            <button
              type="button"
              onClick={() => onPlayTrack(searchResults[0], searchResults.slice(1))}
              className="inline-flex items-center gap-2 rounded-xl bg-[#FAFAFA] px-4 py-2 text-xs font-semibold text-[#09090B] hover:bg-white/90 transition cursor-pointer"
            >
              <Play className="h-3.5 w-3.5 fill-current" />
              <span>Play Top Result</span>
            </button>
          )}
        </div>

        {searchLoading ? (
          <div className="space-y-2">
            {Array.from({ length: 8 }).map((_, idx) => (
              <div key={idx} className="skeleton-shimmer h-14 rounded-xl" />
            ))}
          </div>
        ) : searchResults.length === 0 ? (
          <div className="glass-surface rounded-2xl p-12 text-center">
            <p className="text-sm font-medium text-[#FAFAFA]">No matching songs found</p>
            <p className="mt-1 text-xs text-[#A1A1AA]">
              Try searching with a different track title or artist name.
            </p>
          </div>
        ) : (
          <div className="glass-surface rounded-2xl p-2 space-y-1">
            {searchResults.map((track, idx) => (
              <TrackRow
                key={`${track.videoId}-${idx}`}
                track={track}
                index={idx}
                isActive={currentTrack?.videoId === track.videoId}
                isPlaying={isPlaying}
                isLiked={likedIds.has(track.videoId)}
                playlists={playlists}
                onPlay={(t) => onPlayTrack(t, searchResults.slice(idx + 1))}
                onTogglePlay={onTogglePlay}
                onAddToQueue={onAddToQueue}
                onToggleLike={onToggleLike}
                onAddToPlaylist={onAddToPlaylist}
                onCreatePlaylistClick={onCreatePlaylistClick}
              />
            ))}
          </div>
        )}
      </div>
    );
  }

  // --- EXPLORE VIEW ---
  if (activeView.type === 'explore') {
    return (
      <div className="space-y-7 pb-8">
        <div>
          <div className="inline-flex items-center gap-2 rounded-full bg-white/[0.06] border border-white/[0.08] px-3 py-1 text-[11px] font-medium text-[#A1A1AA] mb-3">
            <Compass className="h-3.5 w-3.5 text-white" />
            <span>Explore Moods & Genres</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#FAFAFA]">
            Discover new soundscapes
          </h1>
        </div>

        <div className="flex flex-wrap gap-2">
          {EXPLORE_GENRES.map((genre) => {
            const active = selectedGenre === genre;
            return (
              <button
                key={genre}
                type="button"
                onClick={() => setSelectedGenre(genre)}
                className={`rounded-full px-4 py-2 text-xs font-medium transition cursor-pointer border ${
                  active
                    ? 'bg-[#FAFAFA] text-[#09090B] border-transparent font-semibold shadow-lg'
                    : 'bg-white/[0.04] text-[#A1A1AA] border-white/[0.08] hover:bg-white/[0.08] hover:text-white'
                }`}
              >
                {genre}
              </button>
            );
          })}
        </div>

        {genreLoading ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
            {Array.from({ length: 10 }).map((_, i) => (
              <div key={i} className="skeleton-shimmer aspect-[4/5] rounded-2xl" />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-4">
            {genreTracks.map((track, idx) => (
              <TrackCard
                key={`${track.videoId}-${idx}`}
                track={track}
                isActive={currentTrack?.videoId === track.videoId}
                isPlaying={isPlaying}
                isLiked={likedIds.has(track.videoId)}
                playlists={playlists}
                onPlay={(t) => onPlayTrack(t, genreTracks.slice(idx + 1))}
                onTogglePlay={onTogglePlay}
                onAddToQueue={onAddToQueue}
                onToggleLike={onToggleLike}
                onAddToPlaylist={onAddToPlaylist}
                onCreatePlaylistClick={onCreatePlaylistClick}
              />
            ))}
          </div>
        )}
      </div>
    );
  }

  // --- TRENDING VIEW ---
  if (activeView.type === 'trending') {
    const trending = homeFeed?.trending || [];
    return (
      <div className="space-y-6 pb-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.06] border border-white/[0.08] px-3 py-1 text-[11px] font-medium text-[#A1A1AA] mb-2">
              <Flame className="h-3.5 w-3.5 text-amber-400" />
              <span>Charts & Viral</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#FAFAFA]">
              Trending Now
            </h1>
          </div>

          {trending.length > 0 && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onPlayTrack(trending[0], trending.slice(1))}
                className="inline-flex items-center gap-2 rounded-xl bg-[#FAFAFA] px-4 py-2 text-xs font-semibold text-[#09090B] hover:bg-white/90 transition cursor-pointer"
              >
                <Play className="h-3.5 w-3.5 fill-current" />
                <span>Play All</span>
              </button>
              <button
                type="button"
                onClick={() => playShuffled(trending)}
                className="inline-flex items-center gap-2 rounded-xl bg-white/[0.06] border border-white/[0.1] px-4 py-2 text-xs font-medium text-[#FAFAFA] hover:bg-white/[0.12] transition cursor-pointer"
              >
                <Shuffle className="h-3.5 w-3.5" />
                <span>Shuffle</span>
              </button>
            </div>
          )}
        </div>

        {homeLoading ? (
          <div className="space-y-2">
            {Array.from({ length: 10 }).map((_, idx) => (
              <div key={idx} className="skeleton-shimmer h-14 rounded-xl" />
            ))}
          </div>
        ) : (
          <div className="glass-surface rounded-2xl p-2 space-y-1">
            {trending.map((track, idx) => (
              <TrackRow
                key={`${track.videoId}-${idx}`}
                track={track}
                index={idx}
                isActive={currentTrack?.videoId === track.videoId}
                isPlaying={isPlaying}
                isLiked={likedIds.has(track.videoId)}
                playlists={playlists}
                onPlay={(t) => onPlayTrack(t, trending.slice(idx + 1))}
                onTogglePlay={onTogglePlay}
                onAddToQueue={onAddToQueue}
                onToggleLike={onToggleLike}
                onAddToPlaylist={onAddToPlaylist}
                onCreatePlaylistClick={onCreatePlaylistClick}
              />
            ))}
          </div>
        )}
      </div>
    );
  }

  // --- LIKED SONGS VIEW ---
  if (activeView.type === 'likes') {
    return (
      <div className="space-y-6 pb-8">
        <div className="glass-surface relative overflow-hidden rounded-2xl p-6 flex flex-wrap items-end justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="flex h-20 w-20 items-center justify-center rounded-2xl bg-gradient-to-br from-rose-500/30 to-purple-500/30 border border-white/[0.12]">
              <Heart className="h-9 w-9 text-rose-400 fill-current" />
            </div>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#A1A1AA]">
                Personal Library • SQLite
              </p>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#FAFAFA] mt-1">
                Liked Songs
              </h1>
              <p className="font-mono-tabular text-xs text-[#A1A1AA] mt-1">
                {likedSongs.length} {likedSongs.length === 1 ? 'track' : 'tracks'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isYtmAuthenticated && (
              <button
                type="button"
                onClick={onSyncYtmLikes}
                className="inline-flex items-center gap-2 rounded-xl bg-white/[0.06] border border-white/[0.1] px-3.5 py-2 text-xs font-medium text-[#FAFAFA] hover:bg-white/[0.12] transition cursor-pointer"
              >
                <RefreshCw className="h-3.5 w-3.5 text-emerald-400" />
                <span>Sync from YTM</span>
              </button>
            )}
            {likedSongs.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={() => onPlayTrack(likedSongs[0], likedSongs.slice(1))}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#FAFAFA] px-4 py-2 text-xs font-semibold text-[#09090B] hover:bg-white/90 transition cursor-pointer"
                >
                  <Play className="h-3.5 w-3.5 fill-current" />
                  <span>Play All</span>
                </button>
                <button
                  type="button"
                  onClick={() => playShuffled(likedSongs)}
                  className="inline-flex items-center gap-2 rounded-xl bg-white/[0.06] border border-white/[0.1] px-4 py-2 text-xs font-medium text-[#FAFAFA] hover:bg-white/[0.12] transition cursor-pointer"
                >
                  <Shuffle className="h-3.5 w-3.5" />
                  <span>Shuffle</span>
                </button>
              </>
            )}
          </div>
        </div>

        {likedSongs.length === 0 ? (
          <div className="glass-surface rounded-2xl p-12 text-center">
            <Heart className="mx-auto h-8 w-8 text-[#A1A1AA]/40 mb-3" />
            <p className="text-sm font-medium text-[#FAFAFA]">No liked songs yet</p>
            <p className="mt-1 text-xs text-[#A1A1AA]">
              Tap the heart icon on any track to save it permanently to your library.
            </p>
          </div>
        ) : (
          <div className="glass-surface rounded-2xl p-2 space-y-1">
            {likedSongs.map((track, idx) => (
              <TrackRow
                key={track.videoId}
                track={track}
                index={idx}
                isActive={currentTrack?.videoId === track.videoId}
                isPlaying={isPlaying}
                isLiked={true}
                playlists={playlists}
                onPlay={(t) => onPlayTrack(t, likedSongs.slice(idx + 1))}
                onTogglePlay={onTogglePlay}
                onAddToQueue={onAddToQueue}
                onToggleLike={onToggleLike}
                onAddToPlaylist={onAddToPlaylist}
                onCreatePlaylistClick={onCreatePlaylistClick}
              />
            ))}
          </div>
        )}
      </div>
    );
  }

  // --- HISTORY VIEW ---
  if (activeView.type === 'history') {
    return (
      <div className="space-y-6 pb-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2 mb-2">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.06] border border-white/[0.08] px-3 py-1 text-[11px] font-medium text-[#A1A1AA]">
                <History className="h-3.5 w-3.5 text-white" />
                <span>Recently Played</span>
              </div>
              {historySynced ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 border border-emerald-400/25 px-2.5 py-1 text-[11px] font-medium text-emerald-300">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                  YouTube Music Synced
                </span>
              ) : (
                <button
                  type="button"
                  onClick={onOpenYtmLogin}
                  className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.05] border border-white/[0.1] px-2.5 py-1 text-[11px] font-medium text-[#A1A1AA] hover:text-white hover:bg-white/[0.1] transition cursor-pointer"
                >
                  Connect YTM Account to Sync
                </button>
              )}
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#FAFAFA]">
              Listening History
            </h1>
          </div>

          {historyTracks.length > 0 && (
            <button
              type="button"
              onClick={onClearHistory}
              className="inline-flex items-center gap-2 rounded-xl bg-white/[0.05] border border-white/[0.08] px-3.5 py-2 text-xs font-medium text-[#A1A1AA] hover:text-rose-400 hover:border-rose-400/30 transition cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Clear History</span>
            </button>
          )}
        </div>

        {historyTracks.length === 0 ? (
          <div className="glass-surface rounded-2xl p-12 text-center">
            <History className="mx-auto h-8 w-8 text-[#A1A1AA]/40 mb-3" />
            <p className="text-sm font-medium text-[#FAFAFA]">Listening history is empty</p>
            <p className="mt-1 text-xs text-[#A1A1AA]">
              Tracks you stream will appear here automatically.
            </p>
          </div>
        ) : (
          <div className="glass-surface rounded-2xl p-2 space-y-1">
            {historyTracks.map((track, idx) => (
              <TrackRow
                key={`${track.videoId}-${track.id || idx}`}
                track={track}
                index={idx}
                showPlayedAt
                isActive={currentTrack?.videoId === track.videoId}
                isPlaying={isPlaying}
                isLiked={likedIds.has(track.videoId)}
                playlists={playlists}
                onPlay={(t) => onPlayTrack(t, historyTracks.slice(idx + 1))}
                onTogglePlay={onTogglePlay}
                onAddToQueue={onAddToQueue}
                onToggleLike={onToggleLike}
                onAddToPlaylist={onAddToPlaylist}
                onCreatePlaylistClick={onCreatePlaylistClick}
              />
            ))}
          </div>
        )}
      </div>
    );
  }

  // --- LIBRARY HUB VIEW (Mobile, Tablet & Desktop Unified Library) ---
  if (activeView.type === 'library') {
    return (
      <div className="space-y-6 pb-8">
        {/* Account & Multi-Device Banner */}
        <div className="glass-surface rounded-2xl p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-full bg-white/[0.08] border border-white/[0.14]">
                {authStatus.authenticated && authStatus.account?.accountPhotoUrl ? (
                  <img
                    src={authStatus.account.accountPhotoUrl}
                    alt={authStatus.account.accountName}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <User className="h-5 w-5 text-[#A1A1AA]" />
                )}
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h1 className="text-lg sm:text-xl font-bold tracking-tight text-[#FAFAFA] truncate">
                    {authStatus.authenticated && authStatus.account
                      ? authStatus.account.accountName
                      : 'Your Library'}
                  </h1>
                  {authStatus.authenticated && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 border border-emerald-400/25 px-2 py-0.5 text-[10px] font-semibold text-emerald-300 shrink-0">
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                      YTM Synced
                    </span>
                  )}
                </div>
                <p className="text-xs text-[#A1A1AA] truncate">
                  {authStatus.authenticated
                    ? 'Liked songs, history & playlists synced with YouTube Music'
                    : 'Connect YouTube Music to sync across all your devices'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {authStatus.authenticated ? (
                <>
                  <button
                    type="button"
                    onClick={onSyncYtmLikes}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-white/[0.06] border border-white/[0.1] px-3 py-2 text-xs font-medium text-[#FAFAFA] hover:bg-white/[0.12] transition cursor-pointer"
                  >
                    <RefreshCw className="h-3.5 w-3.5 text-emerald-400" />
                    <span>Sync Likes</span>
                  </button>
                  <button
                    type="button"
                    onClick={onSyncYtmPlaylists}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-white/[0.06] border border-white/[0.1] px-3 py-2 text-xs font-medium text-[#FAFAFA] hover:bg-white/[0.12] transition cursor-pointer"
                  >
                    <ListMusic className="h-3.5 w-3.5 text-emerald-400" />
                    <span>Sync Playlists</span>
                  </button>
                  <button
                    type="button"
                    onClick={onLogoutYtm}
                    title="Disconnect YouTube Music"
                    className="inline-flex items-center gap-1 rounded-xl bg-white/[0.04] border border-white/[0.08] px-2.5 py-2 text-xs text-[#A1A1AA] hover:text-rose-400 transition cursor-pointer"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={onOpenYtmLogin}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#FAFAFA] px-3.5 py-2 text-xs font-semibold text-[#09090B] hover:bg-white/90 transition cursor-pointer"
                >
                  <LogIn className="h-3.5 w-3.5" />
                  <span>Sign in with Google</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Liked Songs Card */}
        <div
          onClick={() => onNavigate({ type: 'likes' })}
          className="glass-surface group relative overflow-hidden rounded-2xl p-5 flex items-center justify-between gap-4 cursor-pointer hover:border-white/[0.2] transition"
        >
          <div className="flex items-center gap-4 min-w-0">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-rose-500/30 to-purple-500/30 border border-rose-400/30 shadow-lg">
              <Heart className="h-6 w-6 fill-rose-400 text-rose-400" />
            </div>
            <div className="min-w-0">
              <div className="text-base sm:text-lg font-bold text-[#FAFAFA]">Liked Songs</div>
              <div className="text-xs text-[#A1A1AA] mt-0.5">
                {likedSongs.length} {likedSongs.length === 1 ? 'song' : 'songs'}
                {authStatus.authenticated ? ' • Synced with YouTube Music' : ''}
              </div>
            </div>
          </div>

          {likedSongs.length > 0 && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onPlayTrack(likedSongs[0], likedSongs.slice(1));
              }}
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#FAFAFA] text-[#09090B] shadow-lg hover:scale-105 transition cursor-pointer"
            >
              <Play className="h-5 w-5 fill-current ml-0.5" />
            </button>
          )}
        </div>

        {/* Playlists Grid */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Library className="h-4 w-4 text-[#A1A1AA]" />
              <h2 className="text-base sm:text-lg font-bold text-[#FAFAFA]">
                Playlists ({playlists.length})
              </h2>
            </div>
            <button
              type="button"
              onClick={onCreatePlaylistClick}
              className="inline-flex items-center gap-1.5 rounded-xl bg-white/[0.08] border border-white/[0.12] px-3 py-1.5 text-xs font-semibold text-[#FAFAFA] hover:bg-white/[0.14] transition cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>New Playlist</span>
            </button>
          </div>

          {playlists.length === 0 ? (
            <div className="glass-surface rounded-2xl p-10 text-center space-y-3">
              <ListMusic className="mx-auto h-8 w-8 text-[#A1A1AA]/40" />
              <p className="text-sm font-medium text-[#FAFAFA]">No playlists yet</p>
              <div className="flex items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={onCreatePlaylistClick}
                  className="rounded-xl bg-[#FAFAFA] px-4 py-2 text-xs font-semibold text-[#09090B] cursor-pointer"
                >
                  + Create Playlist
                </button>
                {authStatus.authenticated && (
                  <button
                    type="button"
                    onClick={onSyncYtmPlaylists}
                    className="rounded-xl bg-white/[0.08] border border-white/[0.12] px-4 py-2 text-xs font-medium text-[#FAFAFA] cursor-pointer"
                  >
                    Import from YTM
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
              {playlists.map((pl) => (
                <div
                  key={pl.id}
                  onClick={() => onNavigate({ type: 'playlist', playlistId: pl.id })}
                  className="glass-surface group rounded-2xl p-3 hover:border-white/[0.18] transition cursor-pointer flex flex-col gap-2.5"
                >
                  <div className="relative aspect-square w-full overflow-hidden rounded-xl bg-zinc-900 border border-white/[0.08] flex items-center justify-center">
                    {pl.coverThumbnail ? (
                      <img
                        src={pl.coverThumbnail}
                        alt={pl.name}
                        className="h-full w-full object-cover group-hover:scale-105 transition duration-300"
                      />
                    ) : (
                      <ListMusic className="h-9 w-9 text-[#A1A1AA]/50" />
                    )}
                    {pl.ytmPlaylistId && (
                      <span className="absolute top-2 left-2 rounded-md bg-black/70 backdrop-blur-md border border-emerald-400/30 px-1.5 py-0.5 text-[9px] font-semibold text-emerald-300">
                        YTM Synced
                      </span>
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold text-[#FAFAFA]">
                      {pl.name}
                    </div>
                    <div className="text-[11px] text-[#A1A1AA]">
                      {pl.trackCount} {pl.trackCount === 1 ? 'track' : 'tracks'}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  // --- PLAYLIST DETAIL VIEW ---
  if (activeView.type === 'playlist') {
    if (playlistLoading || !activePlaylist) {
      return (
        <div className="space-y-4 pb-8">
          <div className="skeleton-shimmer h-36 rounded-2xl" />
          <div className="skeleton-shimmer h-14 rounded-xl" />
          <div className="skeleton-shimmer h-14 rounded-xl" />
        </div>
      );
    }

    const tracks = activePlaylist.tracks || [];
    const handleMoveTrack = (idx: number, direction: -1 | 1) => {
      const targetIdx = idx + direction;
      if (targetIdx < 0 || targetIdx >= tracks.length) return;
      const reordered = [...tracks];
      [reordered[idx], reordered[targetIdx]] = [reordered[targetIdx], reordered[idx]];
      const trackIds = reordered.map((t) => t.id).filter((id): id is number => typeof id === 'number');
      onReorderPlaylistTracks(activePlaylist.id, trackIds);
    };

    return (
      <div className="space-y-6 pb-8">
        <div className="glass-surface relative overflow-hidden rounded-2xl p-6 flex flex-wrap items-end justify-between gap-4">
          {activePlaylist.coverThumbnail && (
            <img
              src={activePlaylist.coverThumbnail}
              alt=""
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-15 blur-3xl scale-150"
            />
          )}

          <div className="relative flex items-center gap-4">
            <div className="flex h-24 w-24 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-white/[0.06] border border-white/[0.12] shadow-xl">
              {activePlaylist.coverThumbnail ? (
                <img
                  src={activePlaylist.coverThumbnail}
                  alt={activePlaylist.name}
                  className="h-full w-full object-cover"
                />
              ) : (
                <ListMusic className="h-9 w-9 text-[#A1A1AA]" />
              )}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#A1A1AA]">
                  Playlist
                </p>
                {activePlaylist.ytmPlaylistId && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 border border-emerald-400/25 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                    YouTube Music Synced
                  </span>
                )}
              </div>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#FAFAFA] mt-1">
                {activePlaylist.name}
              </h1>
              {activePlaylist.description && (
                <p className="text-xs text-[#A1A1AA] mt-1 max-w-lg">
                  {activePlaylist.description}
                </p>
              )}
              <p className="font-mono-tabular text-xs text-[#A1A1AA] mt-1.5">
                {tracks.length} {tracks.length === 1 ? 'track' : 'tracks'}
              </p>
            </div>
          </div>

          <div className="relative flex flex-wrap items-center gap-2">
            {tracks.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={() => onPlayTrack(tracks[0], tracks.slice(1))}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#FAFAFA] px-4 py-2 text-xs font-semibold text-[#09090B] hover:bg-white/90 transition cursor-pointer"
                >
                  <Play className="h-3.5 w-3.5 fill-current" />
                  <span>Play All</span>
                </button>
                <button
                  type="button"
                  onClick={() => playShuffled(tracks)}
                  className="inline-flex items-center gap-2 rounded-xl bg-white/[0.06] border border-white/[0.1] px-4 py-2 text-xs font-medium text-[#FAFAFA] hover:bg-white/[0.12] transition cursor-pointer"
                >
                  <Shuffle className="h-3.5 w-3.5" />
                  <span>Shuffle</span>
                </button>
              </>
            )}
            {isYtmAuthenticated && (
              <button
                type="button"
                onClick={() => onSyncSinglePlaylistYtm(activePlaylist.id)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500/15 border border-emerald-400/25 px-3 py-2 text-xs font-medium text-emerald-300 hover:bg-emerald-500/25 transition cursor-pointer"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>{activePlaylist.ytmPlaylistId ? 'Refresh YTM' : 'Push to YTM'}</span>
              </button>
            )}
            {onOpenAddSongsToPlaylist && (
              <button
                type="button"
                onClick={onOpenAddSongsToPlaylist}
                className="inline-flex items-center gap-1.5 rounded-xl bg-white/[0.1] border border-white/[0.16] px-3.5 py-2 text-xs font-semibold text-[#FAFAFA] hover:bg-white/[0.18] transition cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onEditPlaylistClick(activePlaylist)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-white/[0.06] border border-white/[0.1] px-3 py-2 text-xs font-medium text-[#FAFAFA] hover:bg-white/[0.12] transition cursor-pointer"
            >
              <Pencil className="h-3.5 w-3.5" />
              <span>Edit</span>
            </button>
            <button
              type="button"
              onClick={() => onDeletePlaylist(activePlaylist.id)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-white/[0.06] border border-white/[0.1] px-3 py-2 text-xs font-medium text-[#A1A1AA] hover:text-rose-400 hover:border-rose-400/30 transition cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {tracks.length === 0 ? (
          <div className="glass-surface rounded-2xl p-12 text-center">
            <ListMusic className="mx-auto h-8 w-8 text-[#A1A1AA]/40 mb-3" />
            <p className="text-sm font-medium text-[#FAFAFA]">This playlist is empty</p>
            <p className="mt-1 text-xs text-[#A1A1AA]">
              Use the &ldquo;Add to playlist&rdquo; menu on any track to add songs here.
            </p>
          </div>
        ) : (
          <div className="glass-surface rounded-2xl p-2 space-y-1">
            {tracks.map((track, idx) => (
              <TrackRow
                key={`${track.id || track.videoId}-${idx}`}
                track={track}
                index={idx}
                isActive={currentTrack?.videoId === track.videoId}
                isPlaying={isPlaying}
                isLiked={likedIds.has(track.videoId)}
                playlists={playlists}
                onPlay={(t) => onPlayTrack(t, tracks.slice(idx + 1))}
                onTogglePlay={onTogglePlay}
                onAddToQueue={onAddToQueue}
                onToggleLike={onToggleLike}
                onAddToPlaylist={onAddToPlaylist}
                onCreatePlaylistClick={onCreatePlaylistClick}
                onMoveUp={idx > 0 ? () => handleMoveTrack(idx, -1) : undefined}
                onMoveDown={idx < tracks.length - 1 ? () => handleMoveTrack(idx, 1) : undefined}
                onRemoveFromPlaylist={() =>
                  onRemoveTrackFromPlaylist(activePlaylist.id, track.id ?? track.videoId)
                }
              />
            ))}
          </div>
        )}
      </div>
    );
  }

  // --- ALBUM DETAIL VIEW ---
  if (activeView.type === 'album') {
    if (albumLoading || !activeAlbum) {
      return (
        <div className="space-y-4 pb-8">
          <div className="skeleton-shimmer h-44 rounded-2xl" />
          {Array.from({ length: 7 }).map((_, idx) => (
            <div key={idx} className="skeleton-shimmer h-14 rounded-xl" />
          ))}
        </div>
      );
    }

    const albumTracks = activeAlbum.tracks || [];
    return (
      <div className="space-y-6 pb-8">
        <div className="glass-surface relative overflow-hidden rounded-2xl p-6 flex flex-wrap items-end justify-between gap-5">
          {activeAlbum.thumbnail && (
            <ArtworkImage
              src={activeAlbum.thumbnail}
              videoId={albumTracks[0]?.videoId}
              loading="eager"
              className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-20 blur-3xl scale-150 saturate-150"
            />
          )}

          <div className="relative flex flex-col sm:flex-row items-start sm:items-end gap-5">
            <div className="h-32 w-32 sm:h-40 sm:w-40 shrink-0 overflow-hidden rounded-2xl bg-zinc-900 border border-white/[0.14] shadow-2xl">
              {activeAlbum.thumbnail ? (
                <ArtworkImage
                  src={activeAlbum.thumbnail}
                  videoId={albumTracks[0]?.videoId}
                  alt={activeAlbum.title}
                  loading="eager"
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center">
                  <Disc3 className="h-10 w-10 text-[#A1A1AA]" />
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#A1A1AA]">
                {activeAlbum.type || 'Album'}
                {activeAlbum.year ? ` • ${activeAlbum.year}` : ''}
              </p>
              <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-[#FAFAFA]">
                {activeAlbum.title}
              </h1>
              <p className="text-sm font-medium text-[#FAFAFA]/90">
                {activeAlbum.artist}
                <span className="text-[#A1A1AA] font-normal">
                  {` • ${albumTracks.length} ${
                    albumTracks.length === 1 ? 'song' : 'songs'
                  }`}
                  {activeAlbum.durationText ? `, ${activeAlbum.durationText}` : ''}
                </span>
              </p>
              {activeAlbum.description && (
                <p className="text-xs text-[#A1A1AA] max-w-xl line-clamp-2 pt-0.5">
                  {activeAlbum.description}
                </p>
              )}
            </div>
          </div>

          {albumTracks.length > 0 && (
            <div className="relative flex items-center gap-2">
              <button
                type="button"
                onClick={() => onPlayTrack(albumTracks[0], albumTracks.slice(1))}
                className="inline-flex items-center gap-2 rounded-xl bg-[#FAFAFA] px-4 py-2 text-xs font-semibold text-[#09090B] hover:bg-white/90 transition cursor-pointer"
              >
                <Play className="h-3.5 w-3.5 fill-current" />
                <span>Play Album</span>
              </button>
              <button
                type="button"
                onClick={() => playShuffled(albumTracks)}
                className="inline-flex items-center gap-2 rounded-xl bg-white/[0.06] border border-white/[0.1] px-4 py-2 text-xs font-medium text-[#FAFAFA] hover:bg-white/[0.12] transition cursor-pointer"
              >
                <Shuffle className="h-3.5 w-3.5" />
                <span>Shuffle</span>
              </button>
            </div>
          )}
        </div>

        {albumTracks.length === 0 ? (
          <div className="glass-surface rounded-2xl p-12 text-center">
            <Disc3 className="mx-auto h-8 w-8 text-[#A1A1AA]/40 mb-3" />
            <p className="text-sm font-medium text-[#FAFAFA]">No album tracks found</p>
          </div>
        ) : (
          <div className="glass-surface rounded-2xl p-2 space-y-1">
            {albumTracks.map((track, idx) => (
              <TrackRow
                key={`${track.videoId}-${idx}`}
                track={track}
                index={idx}
                isActive={currentTrack?.videoId === track.videoId}
                isPlaying={isPlaying}
                isLiked={likedIds.has(track.videoId)}
                playlists={playlists}
                onPlay={(t) => onPlayTrack(t, albumTracks.slice(idx + 1))}
                onTogglePlay={onTogglePlay}
                onAddToQueue={onAddToQueue}
                onToggleLike={onToggleLike}
                onAddToPlaylist={onAddToPlaylist}
                onCreatePlaylistClick={onCreatePlaylistClick}
              />
            ))}
          </div>
        )}
      </div>
    );
  }

  // --- HOME VIEW ---
  const heroTrack = currentTrack || homeFeed?.featured || homeFeed?.trending?.[0] || null;
  const quickPickSource =
    historyTracks.length >= 4
      ? historyTracks.slice(0, 6)
      : [
          ...historyTracks,
          ...(homeFeed?.trending || []).filter(
            (t) => !historyTracks.some((h) => h.videoId === t.videoId)
          ),
        ].slice(0, 6);

  return (
    <div className="space-y-8 pb-8">
      {/* Featured Hero Banner */}
      {homeLoading && !heroTrack ? (
        <div className="skeleton-shimmer h-40 sm:h-64 rounded-2xl sm:rounded-3xl" />
      ) : heroTrack ? (
        <section className="glass-surface relative overflow-hidden rounded-2xl sm:rounded-3xl p-4 sm:p-8 shadow-2xl">
          {heroTrack.thumbnail && (
            <ArtworkImage
              src={heroTrack.thumbnail}
              videoId={heroTrack.videoId}
              loading="eager"
              className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-25 blur-3xl scale-150 saturate-150 transition-all duration-700"
            />
          )}
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#09090B]/90 via-[#09090B]/55 to-transparent" />

          <div className="relative flex flex-row items-center gap-4 sm:gap-6">
            <div className="h-24 w-24 sm:h-44 sm:w-44 shrink-0 overflow-hidden rounded-xl sm:rounded-2xl bg-zinc-900 border border-white/[0.14] shadow-[0_20px_50px_rgba(0,0,0,0.65)]">
              <ArtworkImage
                src={heroTrack.thumbnail}
                videoId={heroTrack.videoId}
                alt={heroTrack.title}
                loading="eager"
                className="h-full w-full object-cover"
              />
            </div>

            <div className="min-w-0 flex-1 space-y-2 sm:space-y-3">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.08] border border-white/[0.1] px-2.5 py-0.5 sm:px-3 sm:py-1 text-[10px] sm:text-[11px] font-medium text-[#FAFAFA]">
                <Sparkles className="h-3 w-3 text-emerald-400" />
                <span>{currentTrack ? 'Active Stream' : 'Featured Release'}</span>
              </div>

              <div>
                <h1 className="text-lg sm:text-4xl font-extrabold tracking-tight text-[#FAFAFA] line-clamp-2 leading-snug">
                  {heroTrack.title}
                </h1>
                <p className="mt-0.5 sm:mt-1 text-xs sm:text-base text-[#A1A1AA] truncate">
                  {heroTrack.artist}
                  {heroTrack.album ? ` • ${heroTrack.album}` : ''}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2.5 pt-0.5 sm:pt-1">
                <button
                  type="button"
                  onClick={() => {
                    if (currentTrack?.videoId === heroTrack.videoId) {
                      onTogglePlay();
                    } else {
                      const rest = (homeFeed?.trending || []).filter(
                        (t) => t.videoId !== heroTrack.videoId
                      );
                      onPlayTrack(heroTrack, rest);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 sm:gap-2 rounded-xl bg-[#FAFAFA] px-3.5 py-2 sm:px-5 sm:py-2.5 text-xs font-semibold text-[#09090B] shadow-lg hover:bg-white/90 hover:scale-[1.02] transition cursor-pointer"
                >
                  <Play className="h-3.5 w-3.5 fill-current" />
                  <span>
                    {currentTrack?.videoId === heroTrack.videoId && isPlaying
                      ? 'Pause'
                      : 'Play Now'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => onAddToQueue(heroTrack)}
                  className="hidden sm:inline-flex items-center gap-2 rounded-xl bg-white/[0.07] border border-white/[0.1] px-4 py-2.5 text-xs font-medium text-[#FAFAFA] hover:bg-white/[0.13] transition cursor-pointer"
                >
                  <ListEnd className="h-3.5 w-3.5" />
                  <span>Add to Queue</span>
                </button>

                <button
                  type="button"
                  onClick={() => onToggleLike(heroTrack)}
                  className={`inline-flex h-9 w-9 items-center justify-center rounded-xl border transition cursor-pointer ${
                    likedIds.has(heroTrack.videoId)
                      ? 'bg-rose-500/15 border-rose-400/30 text-rose-400'
                      : 'bg-white/[0.07] border-white/[0.1] text-[#FAFAFA] hover:bg-white/[0.13]'
                  }`}
                >
                  <Heart
                    className={`h-4 w-4 ${
                      likedIds.has(heroTrack.videoId) ? 'fill-current' : ''
                    }`}
                  />
                </button>

                <PlaylistDropdown
                  track={heroTrack}
                  playlists={playlists}
                  onAddToPlaylist={onAddToPlaylist}
                  onCreatePlaylistClick={onCreatePlaylistClick}
                  triggerClassName="bg-white/[0.07] border border-white/[0.1] !h-9 !w-9 rounded-xl"
                />
              </div>
            </div>
          </div>
        </section>
      ) : null}

      {/* Bento Grid: Quick Picks / Recently Played */}
      <section className="space-y-3.5">
        <div className="flex items-end justify-between">
          <div>
            <h2 className="text-lg font-bold tracking-tight text-[#FAFAFA]">
              {historyTracks.length > 0 ? 'Quick Picks & Recently Played' : 'Quick Picks'}
            </h2>
            <p className="text-xs text-[#A1A1AA] mt-0.5">
              {historyTracks.length > 0
                ? 'Jump straight back into your recent rotation'
                : 'Instant one-click ad-free audio streams'}
            </p>
          </div>
        </div>

        {homeLoading && quickPickSource.length === 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div key={idx} className="skeleton-shimmer h-[72px] rounded-2xl" />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {quickPickSource.map((track, idx) => {
              const active = currentTrack?.videoId === track.videoId;
              return (
                <div
                  key={`${track.videoId}-${idx}`}
                  onClick={() =>
                    active
                      ? onTogglePlay()
                      : onPlayTrack(track, quickPickSource.slice(idx + 1))
                  }
                  className={`group flex items-center gap-3 rounded-2xl p-2.5 transition cursor-pointer border ${
                    active
                      ? 'bg-white/[0.1] border-white/[0.16]'
                      : 'bg-[#121215]/75 border-white/[0.07] hover:bg-white/[0.07] hover:border-white/[0.13]'
                  }`}
                >
                  <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-xl bg-zinc-900">
                    <ArtworkImage
                      src={track.thumbnail}
                      videoId={track.videoId}
                      alt={track.title}
                      className="h-full w-full object-cover"
                    />
                    <div
                      className={`absolute inset-0 flex items-center justify-center bg-black/55 transition-opacity ${
                        active ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                      }`}
                    >
                      {active && isPlaying ? (
                        <div className="flex items-end gap-[2.5px] h-3.5">
                          <span className="h-3 w-[2.5px] rounded-full bg-white eq-bar-1" />
                          <span className="h-3 w-[2.5px] rounded-full bg-white eq-bar-2" />
                          <span className="h-3 w-[2.5px] rounded-full bg-white eq-bar-3" />
                        </div>
                      ) : (
                        <Play className="h-4 w-4 fill-white text-white ml-0.5" />
                      )}
                    </div>
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-semibold text-[#FAFAFA]">
                      {track.title}
                    </div>
                    <div className="truncate text-xs text-[#A1A1AA]">{track.artist}</div>
                  </div>

                  <button
                    type="button"
                    title="Add to queue"
                    onClick={(e) => {
                      e.stopPropagation();
                      onAddToQueue(track);
                    }}
                    className="opacity-0 group-hover:opacity-100 rounded-lg p-1.5 text-[#A1A1AA] hover:bg-white/[0.1] hover:text-white transition cursor-pointer"
                  >
                    <ListEnd className="h-4 w-4" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Trending Carousel */}
      {homeLoading ? (
        <div className="flex gap-4 overflow-hidden">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div key={idx} className="skeleton-shimmer h-60 w-[186px] shrink-0 rounded-2xl" />
          ))}
        </div>
      ) : (
        <HorizontalCarousel
          title="Trending Charts"
          subtitle="Real-time YouTube Music charts"
          tracks={homeFeed?.trending || []}
          currentTrack={currentTrack}
          isPlaying={isPlaying}
          likedIds={likedIds}
          playlists={playlists}
          onPlayTrack={onPlayTrack}
          onTogglePlay={onTogglePlay}
          onAddToQueue={onAddToQueue}
          onToggleLike={onToggleLike}
          onAddToPlaylist={onAddToPlaylist}
          onCreatePlaylistClick={onCreatePlaylistClick}
        />
      )}

      {/* Curated Home Sections */}
      {!homeLoading &&
        (homeFeed?.sections || []).map((section) => (
          <HorizontalCarousel
            key={section.title}
            title={section.title}
            tracks={section.tracks}
            currentTrack={currentTrack}
            isPlaying={isPlaying}
            likedIds={likedIds}
            playlists={playlists}
            onPlayTrack={onPlayTrack}
            onTogglePlay={onTogglePlay}
            onAddToQueue={onAddToQueue}
            onToggleLike={onToggleLike}
            onAddToPlaylist={onAddToPlaylist}
            onCreatePlaylistClick={onCreatePlaylistClick}
          />
        ))}
    </div>
  );
};
