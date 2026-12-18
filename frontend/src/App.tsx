import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Hls from 'hls.js';
import { Eye } from 'lucide-react';
import { api, checkPasscodeStatus, getPreferProxyStream } from './api/client';
import { ArtworkImage } from './components/ArtworkImage';
import { ContextPanel } from './components/ContextPanel';
import { MainContent } from './components/MainContent';
import { MobileBottomNav } from './components/MobileBottomNav';
import { MobilePlayerSheet } from './components/MobilePlayerSheet';
import { NewPlaylistModal } from './components/NewPlaylistModal';
import { PasscodeGate } from './components/PasscodeGate';
import { PlayerBar } from './components/PlayerBar';
import { Sidebar } from './components/Sidebar';
import { TopHeader } from './components/TopHeader';
import { YtmLoginModal } from './components/YtmLoginModal';
import type { SleepTimerMode } from './components/SleepTimerMenu';
import { ytFallbackEngine } from './utils/ytFallbackPlayer';
import type {
  AlbumView,
  AuthStatus,
  ContextTab,
  HomeFeed,
  LyricsResponse,
  NavView,
  PlaylistDetail,
  PlaylistSummary,
  RepeatMode,
  StreamInfo,
  Track,
  TrackDetails,
} from './types/music';

interface CachedStream {
  info: StreamInfo;
  fetchedAt: number;
}

export function App() {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const deck0Ref = useRef<HTMLAudioElement | null>(null);
  const deck1Ref = useRef<HTMLAudioElement | null>(null);
  const activeDeckIdxRef = useRef<0 | 1>(0);
  const crossfadeRafRef = useRef<number | null>(null);
  const crossfadingTrackIdRef = useRef<string | null>(null);
  const prebufferedTrackIdRef = useRef<string | null>(null);
  const extendedQueueSeedRef = useRef<string | null>(null);
  const volumeRef = useRef<number>(0.85);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const cinemaStageRef = useRef<HTMLDivElement | null>(null);
  const cinemaTrackRef = useRef<HTMLDivElement | null>(null);
  const activeCinemaLineRef = useRef<HTMLDivElement | null>(null);
  const cinemaCurrentYRef = useRef<number>(0);
  const cinemaTargetYRef = useRef<number>(0);
  const cinemaRafRef = useRef<number | null>(null);
  const streamCacheRef = useRef<Map<string, CachedStream>>(new Map());
  const usedProxyForCurrentRef = useRef(false);
  const retriedM4aProxyRef = useRef(false);
  const authoritativeDurationRef = useRef<number>(0);
  const playRequestIdRef = useRef(0);
  const hlsRef = useRef<Hls | null>(null);
  const trackEndedLockRef = useRef<string | null>(null);

  // Navigation & Search
  const [activeView, setActiveView] = useState<NavView>({ type: 'home' });
  const [previousView, setPreviousView] = useState<NavView>({ type: 'home' });
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<Track[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [recentSearches, setRecentSearches] = useState<Track[]>(() => {
    try {
      const saved = localStorage.getItem('monoflow_recent_searches');
      return saved ? (JSON.parse(saved) as Track[]) : [];
    } catch {
      return [];
    }
  });

  // Home Feed
  const [homeFeed, setHomeFeed] = useState<HomeFeed | null>(null);
  const [homeLoading, setHomeLoading] = useState(true);

  // Library Data (SQLite)
  const [likedSongs, setLikedSongs] = useState<Track[]>([]);
  const [playlists, setPlaylists] = useState<PlaylistSummary[]>([]);
  const [activePlaylist, setActivePlaylist] = useState<PlaylistDetail | null>(null);
  const [playlistLoading, setPlaylistLoading] = useState(false);
  const [activeAlbum, setActiveAlbum] = useState<AlbumView | null>(null);
  const [albumLoading, setAlbumLoading] = useState(false);
  const [historyTracks, setHistoryTracks] = useState<Track[]>([]);
  const [historySynced, setHistorySynced] = useState(false);
  const [authStatus, setAuthStatus] = useState<AuthStatus>({
    authenticated: false,
    account: null,
  });
  const [ytmLoginOpen, setYtmLoginOpen] = useState(false);

  // Player State
  const [currentTrack, setCurrentTrack] = useState<Track | null>(null);
  const [isLoadingStream, setIsLoadingStream] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(0.85);
  const [isMuted, setIsMuted] = useState(false);
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState<RepeatMode>('off');
  const [automix, setAutomix] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('monoflow_automix');
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });
  const [sleepTimer, setSleepTimer] = useState<SleepTimerMode>({ type: 'off' });
  const [sleepRemainingSeconds, setSleepRemainingSeconds] = useState<number | null>(null);
  const sleepTimerRef = useRef<SleepTimerMode>({ type: 'off' });
  const [queue, setQueue] = useState<Track[]>([]);
  const [playedStack, setPlayedStack] = useState<Track[]>([]);

  // Panels & Modals
  const [contextOpen, setContextOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );
  const [contextTab, setContextTab] = useState<ContextTab>('lyrics');
  const [miniMode, setMiniMode] = useState(false);
  const [bgMode, setBgMode] = useState<'cover' | 'mv'>('cover');
  const [mvVideoUrl, setMvVideoUrl] = useState<string | null>(null);
  const usedVideoProxyRef = useRef(false);
  const [cinemaMode, setCinemaMode] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [mobilePlayerOpen, setMobilePlayerOpen] = useState(false);
  const [isPasscodeLocked, setIsPasscodeLocked] = useState(false);
  const [playlistModalOpen, setPlaylistModalOpen] = useState(false);
  const [editingPlaylist, setEditingPlaylist] = useState<PlaylistDetail | null>(null);

  // Lyrics & Track Details
  const [lyrics, setLyrics] = useState<LyricsResponse | null>(null);
  const [lyricsLoading, setLyricsLoading] = useState(false);
  const [trackDetails, setTrackDetails] = useState<TrackDetails | null>(null);
  const [trackDetailsLoading, setTrackDetailsLoading] = useState(false);

  // Toast Feedback
  const [toast, setToast] = useState<string | null>(null);
  const showToast = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 2600);
    return () => clearTimeout(timer);
  }, [toast]);

  const likedIds = useMemo(
    () => new Set(likedSongs.map((t) => t.videoId)),
    [likedSongs]
  );

  const activeCinemaLyricIndex = useMemo(() => {
    if (!cinemaMode || !lyrics?.synced || !lyrics.lines.length) return -1;
    let idx = -1;
    for (let i = 0; i < lyrics.lines.length; i++) {
      if (lyrics.lines[i].time <= currentTime + 0.18) {
        idx = i;
      } else {
        break;
      }
    }
    return idx;
  }, [cinemaMode, lyrics, currentTime]);

  // Sub-pixel 60/120fps GPU translate3d glide for Cinema Mode lyrics
  useEffect(() => {
    if (!cinemaMode || activeCinemaLyricIndex < 0) {
      cinemaCurrentYRef.current = 0;
      cinemaTargetYRef.current = 0;
      if (cinemaTrackRef.current) {
        cinemaTrackRef.current.style.transform = 'translate3d(0, 0px, 0)';
      }
      return;
    }

    const stage = cinemaStageRef.current;
    const track = cinemaTrackRef.current;
    const activeEl = activeCinemaLineRef.current;
    if (!stage || !track || !activeEl) return;

    const targetY =
      activeEl.offsetTop + activeEl.offsetHeight / 2 - stage.clientHeight / 2;
    cinemaTargetYRef.current = targetY;

    // Snap immediately on first reveal so it doesn't fly in from line 0
    if (cinemaCurrentYRef.current === 0 && activeCinemaLyricIndex > 1) {
      cinemaCurrentYRef.current = targetY;
      track.style.transform = `translate3d(0, ${-targetY}px, 0)`;
      return;
    }

    if (cinemaRafRef.current !== null) return;

    let lastTime = performance.now();
    const step = (now: number) => {
      const t = cinemaTrackRef.current;
      if (!t) {
        cinemaRafRef.current = null;
        return;
      }
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      const diff = cinemaTargetYRef.current - cinemaCurrentYRef.current;
      if (Math.abs(diff) < 0.15) {
        cinemaCurrentYRef.current = cinemaTargetYRef.current;
        t.style.transform = `translate3d(0, ${-cinemaCurrentYRef.current}px, 0)`;
        cinemaRafRef.current = null;
        return;
      }

      const factor = 1 - Math.exp(-5.5 * dt);
      cinemaCurrentYRef.current += diff * factor;
      t.style.transform = `translate3d(0, ${-cinemaCurrentYRef.current}px, 0)`;
      cinemaRafRef.current = requestAnimationFrame(step);
    };

    cinemaRafRef.current = requestAnimationFrame(step);
  }, [cinemaMode, activeCinemaLyricIndex]);

  useEffect(() => {
    return () => {
      if (cinemaRafRef.current !== null) {
        cancelAnimationFrame(cinemaRafRef.current);
      }
    };
  }, []);

  // Initial Load: Home, Likes, Playlists, History, Auth
  const refreshLibrary = useCallback(async () => {
    try {
      const [likesRes, playlistsRes, historyRes, authRes] = await Promise.all([
        api.getLikes(),
        api.getPlaylists(),
        api.getHistory(),
        api.getAuthStatus(),
      ]);
      setLikedSongs(likesRes.tracks);
      setPlaylists(playlistsRes.playlists);
      setHistoryTracks(historyRes.tracks);
      setHistorySynced(Boolean(historyRes.synced));
      setAuthStatus(authRes);
      if (
        localStorage.getItem('monoflow_recent_searches') === null &&
        historyRes.tracks.length > 0
      ) {
        const seeded = historyRes.tracks.slice(0, 8);
        setRecentSearches(seeded);
        localStorage.setItem('monoflow_recent_searches', JSON.stringify(seeded));
      }
    } catch {
      // Backend might still be starting
    }
  }, []);

  const reloadAllFromServer = useCallback(() => {
    streamCacheRef.current.clear();
    setHomeLoading(true);
    api
      .getHome(true)
      .then((feed) => setHomeFeed(feed))
      .catch(() =>
        showToast('Server belum terjangkau — cek pengaturan Server URL di menu Devices')
      )
      .finally(() => setHomeLoading(false));

    refreshLibrary();
  }, [refreshLibrary, showToast]);

  useEffect(() => {
    const onLocked = () => setIsPasscodeLocked(true);
    window.addEventListener('monoflow:auth-locked', onLocked);

    checkPasscodeStatus()
      .then((st) => {
        if (st.passcodeRequired && !st.unlocked) {
          setIsPasscodeLocked(true);
          setHomeLoading(false);
          return;
        }
        setHomeLoading(true);
        api
          .getHome()
          .then((feed) => setHomeFeed(feed))
          .catch(() =>
            showToast('Server belum terjangkau — cek pengaturan Server URL di menu Devices')
          )
          .finally(() => setHomeLoading(false));

        refreshLibrary();
      })
      .catch(() => {
        setHomeLoading(true);
        api
          .getHome()
          .then((feed) => setHomeFeed(feed))
          .catch(() =>
            showToast('Server belum terjangkau — cek pengaturan Server URL di menu Devices')
          )
          .finally(() => setHomeLoading(false));
        refreshLibrary();
      });

    return () => window.removeEventListener('monoflow:auth-locked', onLocked);
  }, [refreshLibrary, showToast]);

  // Load Playlist Detail when viewing a playlist
  const loadPlaylistDetail = useCallback(async (playlistId: number) => {
    setPlaylistLoading(true);
    try {
      const res = await api.getPlaylistDetail(playlistId);
      setActivePlaylist(res.playlist);
    } catch {
      showToast('Failed to load playlist');
    } finally {
      setPlaylistLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    if (activeView.type === 'playlist') {
      loadPlaylistDetail(activeView.playlistId);
    } else if (activeView.type === 'album') {
      let cancelled = false;
      setAlbumLoading(true);
      api
        .getAlbum({
          albumId: activeView.albumId,
          videoId: activeView.videoId,
          title: activeView.title,
          artist: activeView.artist,
        })
        .then((alb) => {
          if (!cancelled) setActiveAlbum(alb);
        })
        .catch(() => {
          if (!cancelled) showToast('Failed to load album');
        })
        .finally(() => {
          if (!cancelled) setAlbumLoading(false);
        });
      return () => {
        cancelled = true;
      };
    }
  }, [activeView, loadPlaylistDetail, showToast]);

  // Debounced Search
  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (!trimmed) {
      if (activeView.type === 'search') {
        setActiveView(previousView);
      }
      setSearchResults([]);
      return;
    }

    if (activeView.type !== 'search') {
      setPreviousView(activeView);
    }
    setActiveView({ type: 'search', query: trimmed });
    setSearchLoading(true);

    const timer = setTimeout(() => {
      api
        .searchSongs(trimmed)
        .then((res) => setSearchResults(res.results))
        .catch(() => showToast('Search failed'))
        .finally(() => setSearchLoading(false));
    }, 360);

    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchQuery]);

  // Keyboard shortcuts (Ctrl/Cmd+K & Spacebar)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
        return;
      }
      const tag = (e.target as HTMLElement)?.tagName;
      if (e.code === 'Space' && tag !== 'INPUT' && tag !== 'TEXTAREA') {
        e.preventDefault();
        if (!currentTrack) return;
        if (ytFallbackEngine.isActive()) {
          if (isPlaying) ytFallbackEngine.pause();
          else ytFallbackEngine.play();
          return;
        }
        const audio = audioRef.current;
        if (!audio) return;
        if (audio.paused) {
          audio.play().catch(() => {});
        } else {
          audio.pause();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [currentTrack, isPlaying]);

  const stopActiveCrossfade = useCallback(() => {
    if (crossfadeRafRef.current !== null) {
      cancelAnimationFrame(crossfadeRafRef.current);
      crossfadeRafRef.current = null;
    }
    const standby =
      activeDeckIdxRef.current === 0 ? deck1Ref.current : deck0Ref.current;
    if (standby && !standby.paused) {
      standby.pause();
    }
    if (audioRef.current) {
      audioRef.current.volume = volumeRef.current;
    }
  }, []);

  // Audio volume sync
  useEffect(() => {
    const eff = isMuted ? 0 : volume;
    volumeRef.current = eff;
    if (audioRef.current && crossfadeRafRef.current === null) {
      audioRef.current.volume = eff;
    }
    ytFallbackEngine.setVolume(volume, isMuted);
  }, [volume, isMuted]);

  // 60fps vocal time sync while playing
  useEffect(() => {
    if (!isPlaying) return;
    let rafId = 0;
    const tick = () => {
      if (audioRef.current && !audioRef.current.paused) {
        setCurrentTime(audioRef.current.currentTime);
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying]);

  // Fetch direct MV video stream when bgMode === 'mv'
  useEffect(() => {
    usedVideoProxyRef.current = false;
    if (bgMode !== 'mv' || !currentTrack?.videoId) {
      setMvVideoUrl(null);
      return;
    }
    if (getPreferProxyStream()) {
      usedVideoProxyRef.current = true;
      setMvVideoUrl(api.getProxyVideoUrl(currentTrack.videoId));
      return;
    }
    let cancelled = false;
    api
      .getVideoStream(currentTrack.videoId)
      .then((res) => {
        if (!cancelled) setMvVideoUrl(res.videoUrl);
      })
      .catch(() => {
        if (!cancelled) setMvVideoUrl(null);
      });
    return () => {
      cancelled = true;
    };
  }, [bgMode, currentTrack?.videoId]);

  // Fetch Lyrics & Track Info whenever active track changes
  useEffect(() => {
    if (!currentTrack) {
      setLyrics(null);
      setTrackDetails(null);
      return;
    }
    let cancelled = false;
    setLyricsLoading(true);
    setTrackDetailsLoading(true);
    api
      .getLyrics(currentTrack.title, currentTrack.artist, currentTrack.duration)
      .then((res) => {
        if (!cancelled) setLyrics(res);
      })
      .catch(() => {
        if (!cancelled) setLyrics(null);
      })
      .finally(() => {
        if (!cancelled) setLyricsLoading(false);
      });

    api
      .getTrackInfo(currentTrack.videoId, currentTrack.title, currentTrack.artist)
      .then((info) => {
        if (!cancelled) setTrackDetails(info);
      })
      .catch(() => {
        if (!cancelled) setTrackDetails(null);
      })
      .finally(() => {
        if (!cancelled) setTrackDetailsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [currentTrack]);

  const handleOpenAlbumForTrack = useCallback(
    (track: Track) => {
      if (searchQuery) setSearchQuery('');
      setCinemaMode(false);
      setActiveView({
        type: 'album',
        albumId: track.albumId || trackDetails?.albumId || undefined,
        videoId: track.videoId,
        title: track.title,
        artist: track.artist,
      });
    },
    [searchQuery, trackDetails?.albumId]
  );

  const recordRecentSearch = useCallback((track: Track) => {
    setRecentSearches((prev) => {
      const next = [track, ...prev.filter((t) => t.videoId !== track.videoId)].slice(
        0,
        12
      );
      try {
        localStorage.setItem('monoflow_recent_searches', JSON.stringify(next));
      } catch {
        // ignore storage quota errors
      }
      return next;
    });
  }, []);

  const handleRemoveRecentSearch = useCallback((videoId: string) => {
    setRecentSearches((prev) => {
      const next = prev.filter((t) => t.videoId !== videoId);
      try {
        localStorage.setItem('monoflow_recent_searches', JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const handleClearRecentSearches = useCallback(() => {
    setRecentSearches([]);
    try {
      localStorage.setItem('monoflow_recent_searches', JSON.stringify([]));
    } catch {
      // ignore
    }
  }, []);

  const destroyHls = useCallback(() => {
    if (hlsRef.current) {
      try {
        hlsRef.current.destroy();
      } catch {
        // ignore
      }
      hlsRef.current = null;
    }
  }, []);

  const attachAndPlayStream = useCallback(
    async (audio: HTMLAudioElement, url: string, isHls?: boolean) => {
      destroyHls();
      if (isHls && Hls.isSupported() && !audio.canPlayType('application/vnd.apple.mpegurl')) {
        await new Promise<void>((resolve, reject) => {
          const hls = new Hls({
            enableWorker: true,
            lowLatencyMode: false,
            startFragPrefetch: true,
          });
          hlsRef.current = hls;
          hls.loadSource(url);
          hls.attachMedia(audio);
          hls.on(Hls.Events.MANIFEST_PARSED, () => {
            audio.play().then(resolve).catch(reject);
          });
          hls.on(Hls.Events.ERROR, (_ev, data) => {
            if (data.fatal) {
              destroyHls();
              reject(new Error(data.details || 'HLS fatal error'));
            }
          });
        });
        return;
      }
      audio.src = url;
      audio.load();
      await audio.play();
    },
    [destroyHls]
  );

  const resolveStreamCached = useCallback(
    async (
      videoId: string,
      title?: string,
      artist?: string,
      duration?: number
    ): Promise<StreamInfo> => {
      const cached = streamCacheRef.current.get(videoId);
      const nowSec = Math.floor(Date.now() / 1000);
      if (cached && cached.info.expiresAt > nowSec + 60) {
        return cached.info;
      }
      const resolved = await api.getStream(videoId, false, title, artist, duration);
      streamCacheRef.current.set(videoId, {
        info: resolved,
        fetchedAt: Date.now(),
      });
      return resolved;
    },
    []
  );

  // Core Play Track Flow
  const playTrack = useCallback(
    async (track: Track, newQueue?: Track[], pushHistory = true) => {
      const requestId = ++playRequestIdRef.current;
      trackEndedLockRef.current = null;
      stopActiveCrossfade();
      destroyHls();
      ytFallbackEngine.stop();
      usedProxyForCurrentRef.current = false;
      retriedM4aProxyRef.current = false;
      crossfadingTrackIdRef.current = null;
      prebufferedTrackIdRef.current = null;

      if (pushHistory && currentTrack && currentTrack.videoId !== track.videoId) {
        setPlayedStack((prev) => [currentTrack, ...prev].slice(0, 30));
      }

      if (newQueue !== undefined) {
        setQueue(newQueue);
      } else {
        // Auto-generate a cohesive Radio Mix when playing an individual song!
        api
          .getRadioMix(track.videoId, 18)
          .then((res) => {
            if (playRequestIdRef.current === requestId && res.tracks.length > 0) {
              setQueue(res.tracks);
            }
          })
          .catch(() => {});
      }

      const initialDur = track.duration || 0;
      authoritativeDurationRef.current = initialDur;
      setCurrentTrack(track);
      setCurrentTime(0);
      setDuration(initialDur);
      setIsLoadingStream(true);

      // Persist play history asynchronously
      api
        .recordHistory(track)
        .then(() => api.getHistory())
        .then((res) => setHistoryTracks(res.tracks))
        .catch(() => {});

      try {
        const audio = audioRef.current;
        if (audio) {
          audio.volume = volumeRef.current;
          const resolved = await resolveStreamCached(
            track.videoId,
            track.title,
            track.artist,
            track.duration
          );
          if (playRequestIdRef.current !== requestId) return;
          if (resolved.duration > 0) {
            authoritativeDurationRef.current = resolved.duration;
            setDuration(resolved.duration);
          }

          // SoundCloud HLS / progressive MP3 or direct stream plays directly on native <audio> in <1s!
          if (resolved.source === 'soundcloud' || !getPreferProxyStream()) {
            try {
              await attachAndPlayStream(audio, resolved.streamUrl, resolved.isHls);
              if (playRequestIdRef.current === requestId) {
                setIsPlaying(true);
              }
              return;
            } catch (directErr) {
              if (playRequestIdRef.current !== requestId) return;
              if (directErr instanceof DOMException && directErr.name === 'AbortError') {
                return;
              }
              if (resolved.source === 'soundcloud') {
                throw directErr;
              }
            }
          }

          // Cloud proxy stream for YouTube URLs
          usedProxyForCurrentRef.current = true;
          await attachAndPlayStream(
            audio,
            api.getProxyStreamUrl(
              track.videoId,
              false,
              undefined,
              track.title,
              track.artist
            ),
            false
          );
          if (playRequestIdRef.current === requestId) {
            setIsPlaying(true);
          }
        }
      } catch (err) {
        if (playRequestIdRef.current !== requestId) return;
        if (err instanceof DOMException && err.name === 'AbortError') return;
        // Desktop / foreground fallback: YouTube official embedded player (instant <1s)
        try {
          await ytFallbackEngine.loadAndPlay(
            track.videoId,
            volumeRef.current,
            isMuted
          );
          if (playRequestIdRef.current === requestId) {
            setIsPlaying(true);
            return;
          }
        } catch {
          // ignore
        }
        setIsPlaying(false);
        showToast('Lagu ini belum dapat diputar — silakan coba lagu lain');
      } finally {
        if (playRequestIdRef.current === requestId) {
          setIsLoadingStream(false);
        }
      }
    },
    [
      attachAndPlayStream,
      currentTrack,
      destroyHls,
      isMuted,
      resolveStreamCached,
      showToast,
      stopActiveCrossfade,
    ]
  );

  // Endless Radio Queue extension when queue runs down to 1 item
  useEffect(() => {
    if (!isPlaying || queue.length !== 1) return;
    const seed = queue[0];
    if (!seed || extendedQueueSeedRef.current === seed.videoId) return;
    extendedQueueSeedRef.current = seed.videoId;

    api
      .getRadioMix(seed.videoId, 14)
      .then((res) => {
        if (!res.tracks.length) return;
        setQueue((prev) => {
          const existing = new Set(prev.map((t) => t.videoId));
          if (currentTrack) existing.add(currentTrack.videoId);
          const fresh = res.tracks.filter((t) => !existing.has(t.videoId));
          return [...prev, ...fresh];
        });
      })
      .catch(() => {});
  }, [isPlaying, queue, currentTrack]);

  // Pre-buffer next track at 18s remaining & Dual-Deck Automix Crossfade at 6s remaining
  // (Disable dual-deck switching on touch/mobile or hidden tabs so the gesture-unlocked primary <audio> advances reliably via onEnded)
  useEffect(() => {
    const isMobileOrHidden =
      (typeof window !== 'undefined' &&
        typeof navigator !== 'undefined' &&
        navigator.maxTouchPoints > 0 &&
        window.innerWidth < 1024) ||
      (typeof document !== 'undefined' && document.hidden);
    if (
      isMobileOrHidden ||
      !isPlaying ||
      !currentTrack ||
      repeat === 'one' ||
      sleepTimer.type === 'end_of_track' ||
      ytFallbackEngine.isActive()
    ) {
      return;
    }
    const effDur = duration > 0 ? duration : currentTrack.duration;
    if (!effDur || effDur < 28 || queue.length === 0) return;

    const remaining = effDur - currentTime;

    // 1. Pre-buffer next song on standby deck (~18s before end)
    if (!shuffle && remaining <= 18 && remaining > 6.2) {
      const nextCand = queue[0];
      if (nextCand && prebufferedTrackIdRef.current !== nextCand.videoId) {
        prebufferedTrackIdRef.current = nextCand.videoId;
        resolveStreamCached(nextCand.videoId, nextCand.title, nextCand.artist)
          .then((resolved) => {
            const standby =
              activeDeckIdxRef.current === 0 ? deck1Ref.current : deck0Ref.current;
            if (standby && standby.paused) {
              standby.volume = 0;
              standby.src = getPreferProxyStream()
                ? api.getProxyStreamUrl(
                    nextCand.videoId,
                    false,
                    undefined,
                    nextCand.title,
                    nextCand.artist
                  )
                : resolved.streamUrl;
              standby.load();
            }
          })
          .catch(() => {});
      }
    }

    // 2. Smooth 5.5s Dual-Deck Equal-Power Crossfade (~6s before end)
    if (
      automix &&
      remaining <= 6 &&
      remaining > 0.4 &&
      crossfadingTrackIdRef.current !== currentTrack.videoId
    ) {
      crossfadingTrackIdRef.current = currentTrack.videoId;
      const nextIdx = shuffle ? Math.floor(Math.random() * queue.length) : 0;
      const nextTrack = queue[nextIdx];
      const remainingQueue = queue.filter((_, i) => i !== nextIdx);

      const outgoingDeck = audioRef.current;
      const nextDeckIdx: 0 | 1 = activeDeckIdxRef.current === 0 ? 1 : 0;
      const incomingDeck = nextDeckIdx === 0 ? deck0Ref.current : deck1Ref.current;

      if (!outgoingDeck || !incomingDeck || !nextTrack) return;

      const requestId = ++playRequestIdRef.current;
      const nextInitialDur = nextTrack.duration || 0;
      authoritativeDurationRef.current = nextInitialDur;
      setPlayedStack((prev) => [currentTrack, ...prev].slice(0, 30));
      setQueue(remainingQueue);
      setCurrentTrack(nextTrack);
      setCurrentTime(0);
      setDuration(nextInitialDur);
      usedProxyForCurrentRef.current = getPreferProxyStream();
      prebufferedTrackIdRef.current = null;

      api
        .recordHistory(nextTrack)
        .then(() => api.getHistory())
        .then((res) => setHistoryTracks(res.tracks))
        .catch(() => {});

      resolveStreamCached(nextTrack.videoId, nextTrack.title, nextTrack.artist)
        .then(async (resolved) => {
          if (playRequestIdRef.current !== requestId) return;
          if (resolved.duration > 0) {
            authoritativeDurationRef.current = resolved.duration;
            setDuration(resolved.duration);
          }
          activeDeckIdxRef.current = nextDeckIdx;
          audioRef.current = incomingDeck;

          const desiredSrc = getPreferProxyStream()
            ? api.getProxyStreamUrl(
                nextTrack.videoId,
                false,
                undefined,
                nextTrack.title,
                nextTrack.artist
              )
            : resolved.streamUrl;
          if (!incomingDeck.src || !incomingDeck.src.includes(desiredSrc.slice(0, 36))) {
            incomingDeck.src = desiredSrc;
            incomingDeck.load();
          }
          incomingDeck.currentTime = 0;
          incomingDeck.volume = 0;
          await incomingDeck.play();
          setIsPlaying(true);

          const fadeMs = 5200;
          const startAt = performance.now();
          const animateFade = (now: number) => {
            const p = Math.min(1, (now - startAt) / fadeMs);
            const baseVol = volumeRef.current;
            // Equal-power DJ crossfade curve
            outgoingDeck.volume = Math.max(0, baseVol * Math.cos((p * Math.PI) / 2));
            incomingDeck.volume = Math.min(1, baseVol * Math.sin((p * Math.PI) / 2));

            if (p < 1) {
              crossfadeRafRef.current = requestAnimationFrame(animateFade);
            } else {
              outgoingDeck.pause();
              outgoingDeck.volume = baseVol;
              incomingDeck.volume = baseVol;
              crossfadeRafRef.current = null;
            }
          };
          crossfadeRafRef.current = requestAnimationFrame(animateFade);
        })
        .catch(() => {
          // Fallback to normal transition if pre-play fails
          activeDeckIdxRef.current = nextDeckIdx === 0 ? 1 : 0;
          audioRef.current = outgoingDeck;
        });
    }
  }, [
    automix,
    currentTime,
    currentTrack,
    duration,
    isPlaying,
    queue,
    repeat,
    resolveStreamCached,
    shuffle,
    sleepTimer.type,
  ]);

  // Spotify-Style Sleep Timer Engine (Countdown + Smooth Fade-Out + End of Track)
  const triggerSleepPause = useCallback(
    (message: string) => {
      stopActiveCrossfade();
      const offMode: SleepTimerMode = { type: 'off' };
      sleepTimerRef.current = offMode;
      setSleepTimer(offMode);
      setSleepRemainingSeconds(null);

      if (ytFallbackEngine.isActive()) {
        ytFallbackEngine.pause();
        ytFallbackEngine.setVolume(volumeRef.current, isMuted);
      }
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.volume = volumeRef.current;
      }
      setIsPlaying(false);
      showToast(message);
    },
    [isMuted, showToast, stopActiveCrossfade]
  );

  const checkSleepCountdown = useCallback(() => {
    const st = sleepTimerRef.current;
    if (st.type !== 'countdown') return;
    const remMs = st.endsAt - Date.now();
    if (remMs <= 0) {
      triggerSleepPause('Pengatur tidur selesai — musik dijeda');
      return;
    }
    setSleepRemainingSeconds(Math.ceil(remMs / 1000));
    // Gentle 4.5s volume fade-out right before sleep pause
    if (remMs <= 4500 && crossfadeRafRef.current === null && audioRef.current) {
      const factor = Math.max(0.04, remMs / 4500);
      audioRef.current.volume = volumeRef.current * factor;
    }
  }, [triggerSleepPause]);

  useEffect(() => {
    if (sleepTimer.type !== 'countdown') return;
    checkSleepCountdown();
    const id = window.setInterval(checkSleepCountdown, 500);
    const onVis = () => checkSleepCountdown();
    document.addEventListener('visibilitychange', onVis);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [sleepTimer, checkSleepCountdown]);

  const handleSetSleepMinutes = useCallback(
    (minutes: number) => {
      const endsAt = Date.now() + minutes * 60 * 1000;
      const next: SleepTimerMode = {
        type: 'countdown',
        endsAt,
        durationMinutes: minutes,
      };
      sleepTimerRef.current = next;
      setSleepTimer(next);
      setSleepRemainingSeconds(minutes * 60);
      if (audioRef.current && crossfadeRafRef.current === null) {
        audioRef.current.volume = volumeRef.current;
      }
      showToast(
        `Pengatur tidur aktif: ${minutes === 60 ? '1 jam' : `${minutes} menit`}`
      );
    },
    [showToast]
  );

  const handleSetSleepEndOfTrack = useCallback(() => {
    stopActiveCrossfade();
    const next: SleepTimerMode = { type: 'end_of_track' };
    sleepTimerRef.current = next;
    setSleepTimer(next);
    setSleepRemainingSeconds(null);
    if (audioRef.current) {
      audioRef.current.volume = volumeRef.current;
    }
    showToast('Pengatur tidur aktif: berhenti di akhir lagu ini');
  }, [showToast, stopActiveCrossfade]);

  const handleExtendSleepMinutes = useCallback(
    (extraMinutes: number) => {
      const cur = sleepTimerRef.current;
      if (cur.type !== 'countdown') return;
      const base = Math.max(Date.now(), cur.endsAt);
      const endsAt = base + extraMinutes * 60 * 1000;
      const next: SleepTimerMode = {
        type: 'countdown',
        endsAt,
        durationMinutes: cur.durationMinutes + extraMinutes,
      };
      sleepTimerRef.current = next;
      setSleepTimer(next);
      setSleepRemainingSeconds(Math.ceil((endsAt - Date.now()) / 1000));
      if (audioRef.current && crossfadeRafRef.current === null) {
        audioRef.current.volume = volumeRef.current;
      }
      showToast(`Pengatur tidur ditambah +${extraMinutes} menit`);
    },
    [showToast]
  );

  const handleCancelSleepTimer = useCallback(() => {
    const off: SleepTimerMode = { type: 'off' };
    sleepTimerRef.current = off;
    setSleepTimer(off);
    setSleepRemainingSeconds(null);
    if (audioRef.current && crossfadeRafRef.current === null) {
      audioRef.current.volume = volumeRef.current;
    }
    showToast('Pengatur tidur dimatikan');
  }, [showToast]);

  const handleGenerateRadioMix = useCallback(async () => {
    if (!currentTrack) return;
    try {
      showToast(`Generating Smart Mix for "${currentTrack.title}"...`);
      const res = await api.getRadioMix(currentTrack.videoId, 18);
      if (res.tracks.length > 0) {
        setQueue(res.tracks);
        showToast(`Smart Mix ready • ${res.tracks.length} tracks queued`);
      }
    } catch {
      showToast('Unable to generate radio mix right now');
    }
  }, [currentTrack, showToast]);

  const handleTogglePlay = useCallback(() => {
    if (!currentTrack) return;
    if (ytFallbackEngine.isActive()) {
      if (ytFallbackEngine.isActuallyPlaying() || isPlaying) {
        ytFallbackEngine.pause();
      } else {
        ytFallbackEngine.play();
      }
      return;
    }
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) {
      audio.play().catch(() => {});
    } else {
      audio.pause();
    }
  }, [currentTrack, isPlaying]);

  const handleNext = useCallback(() => {
    if (!currentTrack) return;
    if (repeat === 'one') {
      if (ytFallbackEngine.isActive()) {
        ytFallbackEngine.seekTo(0);
        ytFallbackEngine.play();
        return;
      }
      if (audioRef.current) {
        audioRef.current.currentTime = 0;
        audioRef.current.play().catch(() => {});
        return;
      }
    }

    if (queue.length > 0) {
      if (shuffle) {
        const nextIdx = Math.floor(Math.random() * queue.length);
        const nextTrack = queue[nextIdx];
        const remaining = queue.filter((_, i) => i !== nextIdx);
        playTrack(nextTrack, remaining);
      } else {
        const [nextTrack, ...rest] = queue;
        playTrack(nextTrack, rest);
      }
      return;
    }

    if (repeat === 'all' && playedStack.length > 0) {
      const cycle = [...playedStack].reverse();
      const [first, ...rest] = cycle;
      playTrack(first, [...rest, currentTrack]);
    } else {
      setIsPlaying(false);
    }
  }, [currentTrack, playedStack, playTrack, queue, repeat, shuffle]);

  const handlePrev = useCallback(() => {
    if (!currentTrack) return;
    if (currentTime > 3) {
      if (ytFallbackEngine.isActive()) {
        ytFallbackEngine.seekTo(0);
      } else if (audioRef.current) {
        audioRef.current.currentTime = 0;
      }
      setCurrentTime(0);
      return;
    }
    if (playedStack.length > 0) {
      const [prevTrack, ...rest] = playedStack;
      setPlayedStack(rest);
      const nextQueue = currentTrack ? [currentTrack, ...queue] : queue;
      playTrack(prevTrack, nextQueue, false);
    } else {
      if (ytFallbackEngine.isActive()) {
        ytFallbackEngine.seekTo(0);
      } else if (audioRef.current) {
        audioRef.current.currentTime = 0;
      }
      setCurrentTime(0);
    }
  }, [currentTime, currentTrack, playedStack, playTrack, queue]);

  const handleSeek = useCallback((time: number) => {
    if (ytFallbackEngine.isActive()) {
      ytFallbackEngine.seekTo(time);
      setCurrentTime(time);
      return;
    }
    const audio = audioRef.current;
    if (!audio) return;
    audio.currentTime = time;
    setCurrentTime(time);
  }, []);

  const handleTrackEnded = useCallback(() => {
    const curId = currentTrack?.videoId || '__none__';
    if (trackEndedLockRef.current === curId) return;
    trackEndedLockRef.current = curId;
    if (sleepTimerRef.current.type === 'end_of_track') {
      triggerSleepPause('Pengatur tidur selesai — berhenti di akhir lagu');
      return;
    }
    handleNext();
  }, [currentTrack?.videoId, handleNext, triggerSleepPause]);

  // Wire Browser YouTube Fallback Engine Callbacks (used on Vercel when direct stream is IP-bound)
  useEffect(() => {
    ytFallbackEngine.setCallbacks({
      onPlay: () => setIsPlaying(true),
      onPause: () => setIsPlaying(false),
      onBuffering: (buf) => setIsLoadingStream(buf),
      onTimeUpdate: (cur, dur) => {
        checkSleepCountdown();
        setCurrentTime(cur);
        if (dur > 0 && Number.isFinite(dur)) {
          authoritativeDurationRef.current = dur;
          setDuration(dur);
        }
      },
      onEnded: () => handleTrackEnded(),
      onError: () => {
        setIsPlaying(false);
        setIsLoadingStream(false);
        showToast('Lagu ini belum dapat diputar — silakan coba lagu lain');
      },
    });
  }, [checkSleepCountdown, handleTrackEnded, showToast]);

  // Native Lock Screen / Control Center Media Session integration (iOS, Android, Desktop)
  useEffect(() => {
    if (!('mediaSession' in navigator) || !currentTrack) return;
    const artSrc = currentTrack.thumbnail || '/monoflow-icon.png';
    navigator.mediaSession.metadata = new MediaMetadata({
      title: currentTrack.title,
      artist: currentTrack.artist,
      album: currentTrack.album || 'MONOFLOW',
      artwork: [
        { src: artSrc, sizes: '96x96', type: 'image/jpeg' },
        { src: artSrc, sizes: '192x192', type: 'image/jpeg' },
        { src: artSrc, sizes: '512x512', type: 'image/jpeg' },
      ],
    });
    navigator.mediaSession.setActionHandler('play', () => {
      if (ytFallbackEngine.isActive()) ytFallbackEngine.play();
      else audioRef.current?.play().catch(() => {});
    });
    navigator.mediaSession.setActionHandler('pause', () => {
      if (ytFallbackEngine.isActive()) ytFallbackEngine.pause();
      else audioRef.current?.pause();
    });
    navigator.mediaSession.setActionHandler('previoustrack', handlePrev);
    navigator.mediaSession.setActionHandler('nexttrack', handleNext);
    try {
      navigator.mediaSession.setActionHandler('seekto', (details) => {
        if (typeof details.seekTime === 'number') {
          handleSeek(details.seekTime);
        }
      });
      navigator.mediaSession.setActionHandler('seekbackward', (details) => {
        const offset = details.seekOffset || 10;
        if (audioRef.current) {
          handleSeek(Math.max(0, audioRef.current.currentTime - offset));
        }
      });
      navigator.mediaSession.setActionHandler('seekforward', (details) => {
        const offset = details.seekOffset || 10;
        if (audioRef.current) {
          handleSeek(audioRef.current.currentTime + offset);
        }
      });
    } catch {
      // Older browsers may not support all seek handlers
    }
  }, [currentTrack, handleNext, handlePrev, handleSeek]);

  useEffect(() => {
    if (!('mediaSession' in navigator) || !currentTrack) return;
    navigator.mediaSession.playbackState = isPlaying ? 'playing' : 'paused';
  }, [currentTrack, isPlaying]);

  useEffect(() => {
    if (!('mediaSession' in navigator) || !currentTrack) return;
    const effDur = duration > 0 ? duration : currentTrack.duration;
    if (effDur > 0 && Number.isFinite(effDur) && typeof navigator.mediaSession.setPositionState === 'function') {
      try {
        navigator.mediaSession.setPositionState({
          duration: effDur,
          playbackRate: 1,
          position: Math.min(Math.max(0, currentTime), effDur),
        });
      } catch {
        // ignore transient duration mismatch
      }
    }
  }, [currentTrack, currentTime, duration]);

  // Library Actions
  const handleToggleLike = useCallback(
    async (track: Track) => {
      const alreadyLiked = likedIds.has(track.videoId);
      try {
        if (alreadyLiked) {
          await api.removeLike(track.videoId);
          setLikedSongs((prev) => prev.filter((t) => t.videoId !== track.videoId));
          showToast('Removed from Liked Songs');
        } else {
          const res = await api.addLike(track);
          setLikedSongs((prev) => [res.track, ...prev.filter((t) => t.videoId !== track.videoId)]);
          showToast('Added to Liked Songs');
        }
      } catch {
        showToast('Failed to update Liked Songs');
      }
    },
    [likedIds, showToast]
  );

  const handleAddToQueue = useCallback(
    (track: Track) => {
      if (!currentTrack) {
        playTrack(track, []);
        return;
      }
      setQueue((prev) => [...prev, track]);
      showToast(`Added "${track.title}" to Up Next`);
    },
    [currentTrack, playTrack, showToast]
  );

  const handleCreateOrEditPlaylist = async (name: string, description: string) => {
    if (editingPlaylist) {
      const res = await api.updatePlaylist(editingPlaylist.id, name, description);
      setActivePlaylist(res.playlist);
      setPlaylists((prev) =>
        prev.map((p) =>
          p.id === res.playlist.id
            ? { ...p, name: res.playlist.name, description: res.playlist.description }
            : p
        )
      );
      setEditingPlaylist(null);
      showToast('Playlist updated');
    } else {
      const res = await api.createPlaylist(name, description);
      setPlaylists((prev) => [res.playlist, ...prev]);
      setActiveView({ type: 'playlist', playlistId: res.playlist.id });
      showToast(`Created "${res.playlist.name}"`);
    }
  };

  const handleDeletePlaylist = async (playlistId: number) => {
    try {
      await api.deletePlaylist(playlistId);
      setPlaylists((prev) => prev.filter((p) => p.id !== playlistId));
      if (activeView.type === 'playlist' && activeView.playlistId === playlistId) {
        setActiveView({ type: 'home' });
      }
      showToast('Playlist deleted');
    } catch {
      showToast('Failed to delete playlist');
    }
  };

  const handleAddTrackToPlaylist = async (playlistId: number, track: Track) => {
    await api.addTrackToPlaylist(playlistId, track);
    const [plList, detail] = await Promise.all([
      api.getPlaylists(),
      activeView.type === 'playlist' && activeView.playlistId === playlistId
        ? api.getPlaylistDetail(playlistId)
        : Promise.resolve(null),
    ]);
    setPlaylists(plList.playlists);
    if (detail) setActivePlaylist(detail.playlist);
    showToast('Saved to playlist');
  };

  const handleRemoveTrackFromPlaylist = async (
    playlistId: number,
    trackRef: number | string
  ) => {
    await api.removeTrackFromPlaylist(playlistId, trackRef);
    await loadPlaylistDetail(playlistId);
    const plList = await api.getPlaylists();
    setPlaylists(plList.playlists);
  };

  const handleReorderPlaylistTracks = async (playlistId: number, trackIds: number[]) => {
    const res = await api.reorderPlaylistTracks(playlistId, trackIds);
    setActivePlaylist(res.playlist);
  };

  const handleClearHistory = async () => {
    await api.clearHistory();
    const res = await api.getHistory();
    setHistoryTracks(res.tracks);
    setHistorySynced(Boolean(res.synced));
    showToast('Local listening history cleared');
  };

  const handleGoogleLoginSuccess = async () => {
    try {
      const status = await api.getAuthStatus();
      setAuthStatus(status);
      const [likesRes, plRes, feed, hist] = await Promise.all([
        api.getLikes(),
        api.getPlaylists(),
        api.getHome(true),
        api.getHistory(),
      ]);
      setLikedSongs(likesRes.tracks);
      setPlaylists(plRes.playlists);
      setHomeFeed(feed);
      setHistoryTracks(hist.tracks);
      setHistorySynced(Boolean(hist.synced));
      showToast(`Signed in as ${status.account?.accountName || 'Google User'}`);
    } catch {
      showToast('Login berhasil, tetapi gagal memuat library');
    }
  };

  const handleYtmLogin = async (headersRaw: string, syncLikes: boolean) => {
    const status = await api.loginWithHeaders(headersRaw);
    setAuthStatus(status);
    if (syncLikes) {
      try {
        const [syncedLikes, syncedPlaylists] = await Promise.all([
          api.syncYtmLikes(),
          api.syncYtmPlaylists(),
        ]);
        setLikedSongs(syncedLikes.tracks);
        setPlaylists(syncedPlaylists.playlists);
      } catch {
        // Ignore non-fatal sync failure
      }
    }
    const [feed, hist] = await Promise.all([api.getHome(true), api.getHistory()]);
    setHomeFeed(feed);
    setHistoryTracks(hist.tracks);
    setHistorySynced(Boolean(hist.synced));
    showToast(
      `Connected as ${status.account?.accountName || 'YouTube Music User'}`
    );
  };

  const handleLogoutYtm = async () => {
    await api.logoutAuth();
    setAuthStatus({ authenticated: false, account: null });
    const [feed, hist] = await Promise.all([api.getHome(true), api.getHistory()]);
    setHomeFeed(feed);
    setHistoryTracks(hist.tracks);
    setHistorySynced(false);
    showToast('Disconnected YouTube Music account');
  };

  const handleSyncYtmLikes = async () => {
    try {
      const res = await api.syncYtmLikes();
      setLikedSongs(res.tracks);
      showToast(`Synced ${res.syncedCount} liked songs from YouTube Music`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to sync likes');
    }
  };

  const handleSyncYtmPlaylists = async () => {
    try {
      showToast('Syncing playlists from YouTube Music...');
      const res = await api.syncYtmPlaylists();
      setPlaylists(res.playlists);
      if (activeView.type === 'playlist') {
        await loadPlaylistDetail(activeView.playlistId);
      }
      showToast(`Synced ${res.syncedCount} playlists from YouTube Music`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to sync playlists');
    }
  };

  const handleSyncSinglePlaylistYtm = async (playlistId: number) => {
    try {
      showToast('Syncing playlist with YouTube Music...');
      const res = await api.syncSinglePlaylistYtm(playlistId);
      setActivePlaylist(res.playlist);
      const plList = await api.getPlaylists();
      setPlaylists(plList.playlists);
      showToast(
        res.mode === 'pushed'
          ? 'Playlist pushed & linked to YouTube Music!'
          : 'Playlist refreshed from YouTube Music!'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to sync playlist');
    }
  };

  return (
    <div className="relative h-[100dvh] w-screen overflow-hidden bg-[#09090B] text-[#FAFAFA]">
      {/* Full-Screen Ambient Canvas (100vw x 100vh): Cover Art or MV */}
      <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
        {currentTrack ? (
          <ArtworkImage
            src={currentTrack.thumbnail}
            videoId={currentTrack.videoId}
            loading="eager"
            className={`h-full w-full object-cover transition-all duration-1000 ${
              cinemaMode ? 'scale-105 opacity-90' : 'scale-105 opacity-55'
            }`}
          />
        ) : (
          <div className="h-full w-full bg-gradient-to-br from-zinc-900 via-[#09090B] to-zinc-950" />
        )}

        {bgMode === 'mv' && mvVideoUrl && (
          <video
            key={mvVideoUrl}
            src={mvVideoUrl}
            autoPlay
            loop
            muted
            playsInline
            onError={() => {
              if (currentTrack?.videoId && !usedVideoProxyRef.current) {
                usedVideoProxyRef.current = true;
                setMvVideoUrl(api.getProxyVideoUrl(currentTrack.videoId));
              } else {
                setMvVideoUrl(null);
              }
            }}
            className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-700 ${
              cinemaMode ? 'opacity-95' : 'opacity-65'
            }`}
          />
        )}

        {/* Dark Vignette Overlay for HUD Readability */}
        <div
          className={`absolute inset-0 transition-opacity duration-500 ${
            cinemaMode
              ? 'bg-[radial-gradient(circle_at_center,transparent_40%,rgba(5,5,8,0.65)_100%)]'
              : 'bg-[radial-gradient(circle_at_center,rgba(9,9,11,0.25)_0%,rgba(9,9,11,0.72)_75%,rgba(9,9,11,0.92)_100%)]'
          }`}
        />
      </div>

      {/* Dual-Deck Hidden HTML5 Audio Elements for Seamless Automix Crossfade */}
      {[0, 1].map((deckIdx) => (
        <audio
          key={deckIdx}
          ref={(el) => {
            if (deckIdx === 0) deck0Ref.current = el;
            else deck1Ref.current = el;
            if (activeDeckIdxRef.current === deckIdx && el) {
              audioRef.current = el;
            }
          }}
          preload="auto"
          playsInline
          onPlay={(e) => {
            if (!ytFallbackEngine.isActive() && e.currentTarget === audioRef.current) setIsPlaying(true);
          }}
          onPause={(e) => {
            if (!ytFallbackEngine.isActive() && e.currentTarget === audioRef.current) setIsPlaying(false);
          }}
          onWaiting={(e) => {
            if (!ytFallbackEngine.isActive() && e.currentTarget === audioRef.current) setIsLoadingStream(true);
          }}
          onCanPlay={(e) => {
            if (!ytFallbackEngine.isActive() && e.currentTarget === audioRef.current) {
              setIsLoadingStream(false);
              if (currentTrack && authoritativeDurationRef.current <= 0) {
                resolveStreamCached(
                  currentTrack.videoId,
                  currentTrack.title,
                  currentTrack.artist
                )
                  .then((resolved) => {
                    if (resolved.duration > 0) {
                      authoritativeDurationRef.current = resolved.duration;
                      setDuration(resolved.duration);
                    }
                  })
                  .catch(() => {});
              }
              // Pre-warm the next 2 tracks in queue in background so next song plays in <0.4s
              if (queue.length > 0) {
                setTimeout(() => {
                  api.prewarmStream(
                    queue[0]?.videoId,
                    queue[0]?.title,
                    queue[0]?.artist,
                    queue[0]?.duration
                  );
                  api.prewarmStream(
                    queue[1]?.videoId,
                    queue[1]?.title,
                    queue[1]?.artist,
                    queue[1]?.duration
                  );
                }, 1200);
              }
            }
          }}
          onTimeUpdate={(e) => {
            if (e.currentTarget === audioRef.current) {
              checkSleepCountdown();
              const t = e.currentTarget.currentTime;
              const known = authoritativeDurationRef.current;
              if (known > 0 && t >= known + 0.6) {
                handleTrackEnded();
                return;
              }
              setCurrentTime(known > 0 ? Math.min(t, known) : t);
            }
          }}
          onLoadedMetadata={(e) => {
            if (e.currentTarget === audioRef.current) {
              const d = e.currentTarget.duration;
              const known = authoritativeDurationRef.current;
              // Guard against YouTube DASH M4A (itag 140) 2x mvhd header duration bug on mobile browsers
              if (Number.isFinite(d) && d > 0) {
                if (known <= 0 || Math.abs(d - known) <= 3) {
                  setDuration(d);
                } else {
                  setDuration(known);
                }
              }
            }
          }}
          onEnded={(e) => {
            if (e.currentTarget === audioRef.current) {
              handleTrackEnded();
            }
          }}
          onError={(e) => {
            if (ytFallbackEngine.isActive() || e.currentTarget !== audioRef.current) return;
            if (
              currentTrack &&
              !usedProxyForCurrentRef.current &&
              audioRef.current
            ) {
              usedProxyForCurrentRef.current = true;
              audioRef.current.src = api.getProxyStreamUrl(
                currentTrack.videoId,
                false,
                undefined,
                currentTrack.title,
                currentTrack.artist
              );
              audioRef.current.load();
              audioRef.current.play().catch(() => {});
            } else if (
              currentTrack &&
              !retriedM4aProxyRef.current &&
              audioRef.current
            ) {
              retriedM4aProxyRef.current = true;
              audioRef.current.src = api.getProxyStreamUrl(
                currentTrack.videoId,
                true,
                'm4a',
                currentTrack.title,
                currentTrack.artist
              );
              audioRef.current.load();
              audioRef.current.play().catch(() => {
                setIsPlaying(false);
                setIsLoadingStream(false);
              });
            } else if (currentTrack && !ytFallbackEngine.isActive()) {
              // Rescue mid-stream error by searching an alternate upload on native <audio>
              const failedTrack = currentTrack;
              api
                .searchSongs(`${failedTrack.title} ${failedTrack.artist}`, 5)
                .then((sr) => {
                  const alt = sr.results.find(
                    (c) => c.videoId && c.videoId !== failedTrack.videoId
                  );
                  if (alt && audioRef.current) {
                    audioRef.current.src = api.getProxyStreamUrl(
                      alt.videoId,
                      false,
                      'm4a',
                      alt.title,
                      alt.artist
                    );
                    audioRef.current.load();
                    return audioRef.current.play();
                  }
                  throw new Error('No alt track');
                })
                .catch(() => {
                  setIsPlaying(false);
                  setIsLoadingStream(false);
                  showToast('Lagu ini belum dapat diputar — silakan coba lagu lain');
                });
            } else {
              setIsPlaying(false);
              setIsLoadingStream(false);
              showToast('Lagu ini belum dapat diputar — silakan coba lagu lain');
            }
          }}
        />
      ))}

      {/* 3-Zone Responsive Floating HUD Layout (Mobile / Tablet / Desktop) */}
      <div
        className="relative z-10 flex h-full gap-0 md:gap-3 lg:gap-4 p-2.5 sm:p-3.5 lg:p-5 transition-all duration-500 ease-out"
        style={{
          paddingTop: 'max(0.625rem, env(safe-area-inset-top))',
        }}
      >
        <div
          className={`h-full transition-all duration-500 ease-out ${
            cinemaMode
              ? 'md:-translate-x-[120%] opacity-0 pointer-events-none'
              : 'opacity-100'
          } w-0 md:w-[64px] lg:w-[225px] xl:w-[238px] shrink-0`}
        >
          <Sidebar
            activeView={activeView}
            playlists={playlists}
            likedCount={likedSongs.length}
            authStatus={authStatus}
            isOpenMobile={mobileSidebarOpen}
            onCloseMobile={() => setMobileSidebarOpen(false)}
            onNavigate={(view) => {
              if (searchQuery) setSearchQuery('');
              setActiveView(view);
            }}
            onFocusSearch={() => searchInputRef.current?.focus()}
            onOpenNewPlaylist={() => {
              setEditingPlaylist(null);
              setPlaylistModalOpen(true);
            }}
            onDeletePlaylist={handleDeletePlaylist}
            onOpenYtmLogin={() => setYtmLoginOpen(true)}
            onLogoutYtm={handleLogoutYtm}
            onSyncYtmLikes={handleSyncYtmLikes}
            onSyncYtmPlaylists={handleSyncYtmPlaylists}
          />
        </div>

        {/* Center Column: Viewport + Bottom Floating Glass Dock */}
        <div className="relative flex min-w-0 min-h-0 flex-1 flex-col">
          <main
            className={`flex h-full min-w-0 min-h-0 flex-1 flex-col gap-3 sm:gap-4 transition-all duration-500 ease-out ${
              cinemaMode ? 'opacity-0 lg:scale-95 pointer-events-none' : 'opacity-100'
            }`}
          >
          <TopHeader
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            searchInputRef={searchInputRef}
            isSearching={searchLoading}
            recentSearches={recentSearches}
            onSelectRecentTrack={(track) => {
              recordRecentSearch(track);
              playTrack(track);
            }}
            onRemoveRecentTrack={handleRemoveRecentSearch}
            onClearRecentSearches={handleClearRecentSearches}
            onSubmitSearch={() => {
              if (searchResults.length > 0) {
                recordRecentSearch(searchResults[0]);
                playTrack(searchResults[0], searchResults.slice(1));
              }
            }}
            contextOpen={contextOpen}
            onToggleContextPanel={() => setContextOpen((v) => !v)}
            onOpenMobileSidebar={() => setMobileSidebarOpen(true)}
            authStatus={authStatus}
            onOpenSignIn={() => setYtmLoginOpen(true)}
            onOpenAccountLibrary={() => {
              if (searchQuery) setSearchQuery('');
              setActiveView({ type: 'library' });
            }}
          />

          <div
            className={`flex-1 min-h-0 overflow-y-auto pr-0.5 sm:pr-1 ${
              miniMode ? 'pb-32 md:pb-16 lg:pb-4' : 'pb-40 md:pb-28 lg:pb-24'
            }`}
          >
            <MainContent
              activeView={activeView}
              homeFeed={homeFeed}
              homeLoading={homeLoading}
              searchResults={searchResults}
              searchLoading={searchLoading}
              likedSongs={likedSongs}
              likedIds={likedIds}
              historyTracks={historyTracks}
              historySynced={historySynced}
              isYtmAuthenticated={authStatus.authenticated}
              authStatus={authStatus}
              playlists={playlists}
              activePlaylist={activePlaylist}
              playlistLoading={playlistLoading}
              activeAlbum={activeAlbum}
              albumLoading={albumLoading}
              currentTrack={currentTrack}
              isPlaying={isPlaying}
              onPlayTrack={(track, queueTracks) => {
                if (activeView.type === 'search') {
                  recordRecentSearch(track);
                }
                playTrack(track, queueTracks);
              }}
              onTogglePlay={handleTogglePlay}
              onAddToQueue={(track) => {
                if (activeView.type === 'search') {
                  recordRecentSearch(track);
                }
                handleAddToQueue(track);
              }}
              onToggleLike={handleToggleLike}
              onAddToPlaylist={handleAddTrackToPlaylist}
              onRemoveTrackFromPlaylist={handleRemoveTrackFromPlaylist}
              onReorderPlaylistTracks={handleReorderPlaylistTracks}
              onCreatePlaylistClick={() => {
                setEditingPlaylist(null);
                setPlaylistModalOpen(true);
              }}
              onEditPlaylistClick={(pl) => {
                setEditingPlaylist(pl);
                setPlaylistModalOpen(true);
              }}
              onDeletePlaylist={handleDeletePlaylist}
              onClearHistory={handleClearHistory}
              onSyncYtmLikes={handleSyncYtmLikes}
              onSyncYtmPlaylists={handleSyncYtmPlaylists}
              onSyncSinglePlaylistYtm={handleSyncSinglePlaylistYtm}
              onOpenYtmLogin={() => setYtmLoginOpen(true)}
              onLogoutYtm={handleLogoutYtm}
              onNavigate={(view) => {
                if (searchQuery) setSearchQuery('');
                setActiveView(view);
              }}
              onOpenAddSongsToPlaylist={() => {
                setContextTab('add');
                setContextOpen(true);
              }}
            />
          </div>
          </main>

          {/* Persistent Floating Bottom Glass Dock (above MobileBottomNav on phones, floating dock on tablet/desktop) */}
          <div
            style={{
              bottom: undefined,
            }}
            className={`fixed bottom-[calc(3.85rem+env(safe-area-inset-bottom))] left-2.5 right-2.5 md:bottom-3 md:left-3 md:right-3 lg:absolute lg:bottom-0 lg:left-1/2 lg:right-auto lg:-translate-x-1/2 lg:w-[calc(100%-8px)] lg:max-w-3xl z-30 transition-all duration-500 ease-out ${
              cinemaMode
                ? 'translate-y-[160%] opacity-0 pointer-events-none'
                : 'translate-y-0 opacity-100'
            }`}
          >
            <PlayerBar
              currentTrack={currentTrack}
              isPlaying={isPlaying}
              isLoadingStream={isLoadingStream}
              currentTime={currentTime}
              duration={duration}
              volume={volume}
              isMuted={isMuted}
              shuffle={shuffle}
              repeat={repeat}
              isLiked={currentTrack ? likedIds.has(currentTrack.videoId) : false}
              playlists={playlists}
              contextOpen={contextOpen}
              contextTab={contextTab}
              miniMode={miniMode}
              bgMode={bgMode}
              automix={automix}
              sleepTimer={sleepTimer}
              sleepRemainingSeconds={sleepRemainingSeconds}
              onSetSleepMinutes={handleSetSleepMinutes}
              onSetSleepEndOfTrack={handleSetSleepEndOfTrack}
              onExtendSleepMinutes={handleExtendSleepMinutes}
              onCancelSleepTimer={handleCancelSleepTimer}
              onToggleAutomix={() => {
                setAutomix((prev) => {
                  const next = !prev;
                  if (!next) stopActiveCrossfade();
                  try {
                    localStorage.setItem('monoflow_automix', String(next));
                  } catch {
                    // ignore
                  }
                  showToast(
                    next
                      ? 'Automix Crossfade ON (6s smooth transition)'
                      : 'Automix Crossfade OFF'
                  );
                  return next;
                });
              }}
              onTogglePlay={handleTogglePlay}
              onPrev={handlePrev}
              onNext={handleNext}
              onSeek={handleSeek}
              onVolumeChange={(val) => {
                setVolume(val);
                if (val > 0 && isMuted) setIsMuted(false);
              }}
              onToggleMute={() => setIsMuted((m) => !m)}
              onToggleShuffle={() => setShuffle((s) => !s)}
              onCycleRepeat={() =>
                setRepeat((r) => (r === 'off' ? 'all' : r === 'all' ? 'one' : 'off'))
              }
              onToggleLike={handleToggleLike}
              onAddToPlaylist={handleAddTrackToPlaylist}
              onCreatePlaylistClick={() => {
                setEditingPlaylist(null);
                setPlaylistModalOpen(true);
              }}
              onOpenContextTab={(tab) => {
                if (contextOpen && contextTab === tab) {
                  setContextOpen(false);
                } else {
                  setContextTab(tab);
                  setContextOpen(true);
                }
              }}
              onClickTitle={handleOpenAlbumForTrack}
              onClickArtwork={() => {
                setContextTab('details');
                setContextOpen(true);
              }}
              onToggleMiniMode={() => setMiniMode((m) => !m)}
              onToggleBgMode={() => setBgMode((m) => (m === 'cover' ? 'mv' : 'cover'))}
              onToggleCinemaMode={() => setCinemaMode(true)}
              onExpandMobilePlayer={() => setMobilePlayerOpen(true)}
            />
          </div>
        </div>

        {/* Right Slide-Over Context Panel */}
        <div
          className={`h-full transition-all duration-500 ease-out ${
            cinemaMode
              ? 'lg:translate-x-[120%] opacity-0 pointer-events-none'
              : 'opacity-100'
          } ${contextOpen ? 'w-0 lg:w-[24%] lg:min-w-[250px] lg:max-w-[350px] shrink-0' : 'w-0 overflow-hidden'}`}
        >
          <ContextPanel
            isOpen={contextOpen}
            activeTab={contextTab}
            onTabChange={setContextTab}
            onClose={() => setContextOpen(false)}
            currentTrack={currentTrack}
            isPlaying={isPlaying}
            currentTime={currentTime}
            lyrics={lyrics}
            lyricsLoading={lyricsLoading}
            trackDetails={trackDetails}
            trackDetailsLoading={trackDetailsLoading}
            onOpenAlbum={handleOpenAlbumForTrack}
            onSeek={handleSeek}
            queue={queue}
            onPlayTrack={playTrack}
            onRemoveFromQueue={(idx) =>
              setQueue((prev) => prev.filter((_, i) => i !== idx))
            }
            onReorderQueue={(fromIdx, toIdx) =>
              setQueue((prev) => {
                const next = [...prev];
                const [moved] = next.splice(fromIdx, 1);
                next.splice(toIdx, 0, moved);
                return next;
              })
            }
            onClearQueue={() => setQueue([])}
            onGenerateRadioMix={handleGenerateRadioMix}
            onEnterCinemaMode={() => setCinemaMode(true)}
            activePlaylist={activePlaylist}
            onAddTrackToPlaylist={handleAddTrackToPlaylist}
          />
        </div>
      </div>

      {/* Cinema Mode Ambient Running Lyrics */}
      {currentTrack && !lyrics?.synced && lyrics?.plainLyrics && cinemaMode && (
        <div className="fixed inset-x-0 bottom-16 top-16 z-30 mx-auto max-w-2xl overflow-y-auto px-6 py-8 text-center">
          <pre className="hud-text-shadow whitespace-pre-wrap font-sans text-lg sm:text-2xl font-bold leading-relaxed text-white/90">
            {lyrics.plainLyrics}
          </pre>
        </div>
      )}

      {currentTrack && lyrics?.synced && lyrics.lines.length > 0 && (
        <div
          aria-hidden={!cinemaMode}
          className={`pointer-events-none fixed inset-x-0 bottom-0 z-30 flex flex-col items-center justify-end pb-10 sm:pb-14 px-6 transition-opacity duration-700 ease-out ${
            cinemaMode ? 'opacity-100' : 'opacity-0'
          }`}
        >
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-72 bg-gradient-to-t from-black/75 via-black/30 to-transparent" />

          <div
            ref={cinemaStageRef}
            style={{
              maskImage:
                'linear-gradient(to bottom, transparent 0%, black 22%, black 78%, transparent 100%)',
              WebkitMaskImage:
                'linear-gradient(to bottom, transparent 0%, black 22%, black 78%, transparent 100%)',
            }}
            className="relative h-48 sm:h-56 w-full max-w-4xl overflow-hidden"
          >
            {activeCinemaLyricIndex === -1 ? (
              <div className="flex h-full items-center justify-center text-xl sm:text-2xl font-bold tracking-[0.35em] text-white/55 animate-pulse hud-text-shadow">
                ♪ ♪ ♪
              </div>
            ) : (
              <div
                ref={cinemaTrackRef}
                className="will-change-transform flex flex-col items-center gap-5 sm:gap-6 text-center"
              >
                {lyrics.lines.map((line, index) => {
                  const isActive = index === activeCinemaLyricIndex;
                  const isPast = index < activeCinemaLyricIndex;
                  const distance = Math.abs(index - activeCinemaLyricIndex);

                  const opacityClass = isActive
                    ? 'opacity-100 scale-100'
                    : distance === 1
                    ? isPast
                      ? 'opacity-25 scale-[0.92]'
                      : 'opacity-45 scale-[0.94]'
                    : 'opacity-10 scale-[0.88]';

                  return (
                    <div
                      key={`${line.time}-${index}`}
                      ref={isActive ? activeCinemaLineRef : undefined}
                      className={`max-w-3xl px-4 will-change-[transform,opacity] transition-[transform,opacity] duration-700 ease-[cubic-bezier(0.16,1,0.3,1)] ${opacityClass}`}
                    >
                      <p className="hud-text-shadow text-xl sm:text-3xl md:text-4xl font-extrabold leading-snug tracking-tight text-white">
                        {line.text}
                      </p>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Cinema Mode Restore HUD Pill */}
      {cinemaMode && (
        <button
          type="button"
          onClick={() => setCinemaMode(false)}
          className="fixed bottom-5 right-5 z-50 glass-elevated inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-medium text-[#FAFAFA] shadow-2xl hover:bg-white/[0.15] transition cursor-pointer"
        >
          <Eye className="h-3.5 w-3.5" />
          <span>Show HUD</span>
        </button>
      )}

      {/* Mobile Bottom Tab Bar (< md) */}
      {!cinemaMode && (
        <MobileBottomNav
          activeView={activeView}
          hasSyncedYtm={authStatus.authenticated}
          onNavigate={(view) => {
            if (searchQuery) setSearchQuery('');
            setActiveView(view);
          }}
        />
      )}

      {/* Full-Screen Native Mobile Player Sheet */}
      <MobilePlayerSheet
        isOpen={mobilePlayerOpen}
        onClose={() => setMobilePlayerOpen(false)}
        currentTrack={currentTrack}
        isPlaying={isPlaying}
        isLoadingStream={isLoadingStream}
        currentTime={currentTime}
        duration={duration}
        shuffle={shuffle}
        repeat={repeat}
        isLiked={currentTrack ? likedIds.has(currentTrack.videoId) : false}
        automix={automix}
        sleepTimer={sleepTimer}
        sleepRemainingSeconds={sleepRemainingSeconds}
        onSetSleepMinutes={handleSetSleepMinutes}
        onSetSleepEndOfTrack={handleSetSleepEndOfTrack}
        onExtendSleepMinutes={handleExtendSleepMinutes}
        onCancelSleepTimer={handleCancelSleepTimer}
        bgMode={bgMode}
        mvVideoUrl={mvVideoUrl}
        playlists={playlists}
        lyrics={lyrics}
        lyricsLoading={lyricsLoading}
        trackDetails={trackDetails}
        trackDetailsLoading={trackDetailsLoading}
        queue={queue}
        onTogglePlay={handleTogglePlay}
        onPrev={handlePrev}
        onNext={handleNext}
        onSeek={handleSeek}
        onToggleShuffle={() => setShuffle((s) => !s)}
        onCycleRepeat={() =>
          setRepeat((r) => (r === 'off' ? 'all' : r === 'all' ? 'one' : 'off'))
        }
        onToggleLike={handleToggleLike}
        onToggleAutomix={() => {
          setAutomix((prev) => {
            const next = !prev;
            if (!next) stopActiveCrossfade();
            try {
              localStorage.setItem('monoflow_automix', String(next));
            } catch {
              // ignore
            }
            return next;
          });
        }}
        onToggleBgMode={() => setBgMode((m) => (m === 'cover' ? 'mv' : 'cover'))}
        onEnterCinemaMode={() => setCinemaMode(true)}
        onAddToPlaylist={handleAddTrackToPlaylist}
        onCreatePlaylistClick={() => {
          setEditingPlaylist(null);
          setPlaylistModalOpen(true);
        }}
        onOpenAlbum={handleOpenAlbumForTrack}
        onPlayTrackFromQueue={playTrack}
        onRemoveFromQueue={(idx) =>
          setQueue((prev) => prev.filter((_, i) => i !== idx))
        }
        onReorderQueue={(fromIdx, toIdx) =>
          setQueue((prev) => {
            const next = [...prev];
            const [moved] = next.splice(fromIdx, 1);
            next.splice(toIdx, 0, moved);
            return next;
          })
        }
        onClearQueue={() => setQueue([])}
        onGenerateRadioMix={handleGenerateRadioMix}
      />

      {/* Private Cloud Passcode Lock Gate */}
      <PasscodeGate
        isLocked={isPasscodeLocked}
        onUnlocked={() => {
          setIsPasscodeLocked(false);
          reloadAllFromServer();
        }}
      />

      {/* Create / Rename Playlist Modal */}
      <NewPlaylistModal
        isOpen={playlistModalOpen}
        initialName={editingPlaylist?.name || ''}
        initialDescription={editingPlaylist?.description || ''}
        title={editingPlaylist ? 'Edit Playlist' : 'Create Playlist'}
        submitLabel={editingPlaylist ? 'Save Changes' : 'Create Playlist'}
        onClose={() => {
          setPlaylistModalOpen(false);
          setEditingPlaylist(null);
        }}
        onSubmit={handleCreateOrEditPlaylist}
      />

      {/* Connect YouTube Music Modal */}
      <YtmLoginModal
        isOpen={ytmLoginOpen}
        onClose={() => setYtmLoginOpen(false)}
        authStatus={authStatus}
        onLogin={handleYtmLogin}
        onGoogleLoginSuccess={handleGoogleLoginSuccess}
      />

      {/* Toast Notification */}
      {toast && (
        <div className="fixed top-5 right-5 z-50 glass-elevated rounded-xl px-4 py-2.5 text-xs font-medium text-[#FAFAFA] shadow-2xl border border-white/[0.14]">
          {toast}
        </div>
      )}
    </div>
  );
}

export default App;
