import type {
  AlbumView,
  AuthStatus,
  HomeFeed,
  LyricsResponse,
  PlaylistDetail,
  PlaylistSummary,
  ServerInfo,
  StreamInfo,
  Track,
  TrackDetails,
} from '../types/music';

const STORAGE_API_BASE_KEY = 'monoflow_api_base';
const STORAGE_PROXY_STREAM_KEY = 'monoflow_prefer_proxy_stream';
const STORAGE_PASSCODE_KEY = 'monoflow_passcode';
const STORAGE_YTM_SESSION_KEY = 'monoflow_ytm_session_b64';
const STORAGE_GOOGLE_OAUTH_KEY = 'monoflow_google_oauth';
const STORAGE_CLIENT_ID_KEY = 'monoflow_client_id';

// Capture Google OAuth redirect token from URL hash on mobile browsers
try {
  if (typeof window !== 'undefined' && window.location.hash.includes('monoflow_oauth=')) {
    const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    const tok = hashParams.get('monoflow_oauth');
    if (tok) {
      localStorage.setItem(STORAGE_GOOGLE_OAUTH_KEY, tok);
      window.history.replaceState(
        {},
        '',
        `${window.location.pathname}${window.location.search}`
      );
    }
  }
} catch {
  // ignore storage errors
}

function getOrCreateClientId(): string {
  try {
    let cid = localStorage.getItem(STORAGE_CLIENT_ID_KEY);
    if (!cid) {
      const rand =
        typeof crypto !== 'undefined' && 'randomUUID' in crypto
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      cid = `anon:${rand}`;
      localStorage.setItem(STORAGE_CLIENT_ID_KEY, cid);
    }
    return cid;
  } catch {
    return 'default';
  }
}

export function getGoogleOAuthToken(): string {
  try {
    return localStorage.getItem(STORAGE_GOOGLE_OAUTH_KEY) || '';
  } catch {
    return '';
  }
}

export function saveGoogleOAuthToken(token: string): void {
  try {
    if (token.trim()) {
      localStorage.setItem(STORAGE_GOOGLE_OAUTH_KEY, token.trim());
    }
  } catch {
    // ignore
  }
}

export function clearGoogleOAuthToken(): void {
  try {
    localStorage.removeItem(STORAGE_GOOGLE_OAUTH_KEY);
  } catch {
    // ignore
  }
}

export function getGoogleLoginUrl(mode: 'popup' | 'redirect' = 'popup'): string {
  const base = getApiBase();
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const qs = new URLSearchParams({ mode });
  if (origin) qs.set('origin', origin);
  return `${base}/api/auth/google/login?${qs.toString()}`;
}

function encodeUtf8Base64(str: string): string {
  try {
    const bytes = new TextEncoder().encode(str);
    let bin = '';
    bytes.forEach((b) => {
      bin += String.fromCharCode(b);
    });
    return btoa(bin);
  } catch {
    return '';
  }
}

function normalizeBaseUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  if (!/^https?:\/\//i.test(trimmed)) {
    return `http://${trimmed}`;
  }
  return trimmed;
}

export function getApiBase(): string {
  try {
    const saved = localStorage.getItem(STORAGE_API_BASE_KEY);
    if (saved && saved.trim()) {
      return normalizeBaseUrl(saved);
    }
  } catch {
    // ignore
  }
  return normalizeBaseUrl(import.meta.env.VITE_API_BASE ?? '');
}

export function setApiBase(url: string): string {
  const normalized = normalizeBaseUrl(url);
  try {
    if (normalized) {
      localStorage.setItem(STORAGE_API_BASE_KEY, normalized);
    } else {
      localStorage.removeItem(STORAGE_API_BASE_KEY);
    }
  } catch {
    // ignore
  }
  return normalized;
}

export function getAppPasscode(): string {
  try {
    return (localStorage.getItem(STORAGE_PASSCODE_KEY) || '').trim();
  } catch {
    return '';
  }
}

export function setAppPasscode(pin: string): void {
  try {
    const trimmed = pin.trim();
    if (trimmed) {
      localStorage.setItem(STORAGE_PASSCODE_KEY, trimmed);
    } else {
      localStorage.removeItem(STORAGE_PASSCODE_KEY);
    }
  } catch {
    // ignore
  }
}

function getSavedYtmSessionB64(): string {
  try {
    return localStorage.getItem(STORAGE_YTM_SESSION_KEY) || '';
  } catch {
    return '';
  }
}

function saveYtmSessionRaw(headersRaw: string): void {
  try {
    const encoded = encodeUtf8Base64(headersRaw.trim());
    if (encoded) {
      localStorage.setItem(STORAGE_YTM_SESSION_KEY, encoded);
    }
  } catch {
    // ignore
  }
}

function clearYtmSessionRaw(): void {
  try {
    localStorage.removeItem(STORAGE_YTM_SESSION_KEY);
  } catch {
    // ignore
  }
}

export function getPreferProxyStream(): boolean {
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname;
  // On cloud hosts (including Vercel), ALWAYS stream via chunked 206 Range Proxy so native HTML5 <audio> works in background tabs & mobile lock screen
  if (
    host.endsWith('.vercel.app') ||
    host.endsWith('.hf.space') ||
    host.endsWith('.onrender.com') ||
    (window.location.protocol === 'https:' && host !== 'localhost' && host !== '127.0.0.1')
  ) {
    return true;
  }
  try {
    const saved = localStorage.getItem(STORAGE_PROXY_STREAM_KEY);
    if (saved !== null) {
      return saved === 'true';
    }
  } catch {
    // ignore
  }
  return false;
}

export function setPreferProxyStream(enabled: boolean): void {
  try {
    localStorage.setItem(STORAGE_PROXY_STREAM_KEY, String(enabled));
  } catch {
    // ignore
  }
}

export async function checkPasscodeStatus(
  candidatePin?: string
): Promise<{ passcodeRequired: boolean; unlocked: boolean }> {
  const base = getApiBase();
  const pin = candidatePin !== undefined ? candidatePin.trim() : getAppPasscode();
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (pin) {
    headers['X-Monoflow-Key'] = pin;
  }
  const res = await fetch(`${base}/api/auth/passcode-status`, {
    method: 'GET',
    headers,
  });
  if (!res.ok) {
    throw new Error(`Status check failed (${res.status})`);
  }
  return res.json() as Promise<{ passcodeRequired: boolean; unlocked: boolean }>;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const base = getApiBase();
  const pin = getAppPasscode();
  const googleOAuth = getGoogleOAuthToken();
  const ytmSession = getSavedYtmSessionB64();
  const extraHeaders: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Client-Id': getOrCreateClientId(),
  };
  if (pin) {
    extraHeaders['X-Monoflow-Key'] = pin;
  }
  if (googleOAuth) {
    extraHeaders['X-Monoflow-OAuth'] = googleOAuth;
  } else if (ytmSession) {
    extraHeaders['X-Ytm-Session'] = ytmSession;
  }

  const response = await fetch(`${base}${path}`, {
    ...init,
    credentials: 'include',
    headers: {
      ...extraHeaders,
      ...(init?.headers ?? {}),
    },
  });

  const refreshedOAuth = response.headers.get('X-Refreshed-OAuth');
  if (refreshedOAuth) {
    saveGoogleOAuthToken(refreshedOAuth);
  }

  if (!response.ok) {
    let message = `Request failed (${response.status})`;
    try {
      const errBody = await response.json();
      if (response.status === 401 && errBody?.passcodeRequired) {
        window.dispatchEvent(new CustomEvent('monoflow:auth-locked'));
      }
      if (errBody?.detail) {
        message =
          typeof errBody.detail === 'string'
            ? errBody.detail
            : JSON.stringify(errBody.detail);
      }
    } catch {
      // ignore non-json error bodies
    }
    throw new Error(message);
  }

  return response.json() as Promise<T>;
}

function appendTokenQuery(url: string): string {
  const pin = getAppPasscode();
  if (!pin) return url;
  const sep = url.includes('?') ? '&' : '?';
  return `${url}${sep}token=${encodeURIComponent(pin)}`;
}

let _preferredContainer: 'webm' | 'm4a' | null = null;
export function getPreferredAudioContainer(): 'webm' | 'm4a' {
  if (_preferredContainer) return _preferredContainer;
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return 'm4a';
  }
  const ua = navigator.userAgent || '';
  const isAppleWebKit =
    /iPhone|iPad|iPod/i.test(ua) ||
    (/Safari/i.test(ua) && !/Chrome|Chromium|CriOS|Edg|OPR|Android/i.test(ua));
  if (isAppleWebKit) {
    _preferredContainer = 'm4a';
    return 'm4a';
  }
  try {
    const audio = document.createElement('audio');
    const canOpus = audio.canPlayType('audio/webm; codecs="opus"');
    _preferredContainer = canOpus === 'probably' || canOpus === 'maybe' ? 'webm' : 'm4a';
  } catch {
    _preferredContainer = 'm4a';
  }
  return _preferredContainer;
}

const _prewarmedIds = new Set<string>();

export const api = {
  prewarmStream: (videoId?: string, title?: string, artist?: string, duration?: number) => {
    if (!videoId || _prewarmedIds.has(videoId)) return;
    _prewarmedIds.add(videoId);
    const container = getPreferredAudioContainer();
    const qs = new URLSearchParams({ container });
    if (title) qs.set('title', title);
    if (artist) qs.set('artist', artist);
    if (duration && duration > 0) qs.set('duration', String(Math.round(duration)));
    request<StreamInfo>(
      `/api/stream/${encodeURIComponent(videoId)}?${qs.toString()}`
    ).catch(() => {
      _prewarmedIds.delete(videoId);
    });
  },

  getServerInfo: () => request<ServerInfo>('/api/server-info'),

  getHome: (refresh = false) =>
    request<HomeFeed>(`/api/home${refresh ? '?refresh=true' : ''}`),

  searchSongs: (query: string, limit = 25) =>
    request<{ query: string; results: Track[] }>(
      `/api/search?q=${encodeURIComponent(query)}&limit=${limit}`
    ),

  getRadioMix: (videoId: string, limit = 18) =>
    request<{ videoId: string; tracks: Track[] }>(
      `/api/radio/${encodeURIComponent(videoId)}?limit=${limit}`
    ),

  getAlbum: (params: {
    albumId?: string;
    videoId?: string;
    title?: string;
    artist?: string;
  }) => {
    const qs = new URLSearchParams();
    if (params.albumId) qs.set('albumId', params.albumId);
    if (params.videoId) qs.set('videoId', params.videoId);
    if (params.title) qs.set('title', params.title);
    if (params.artist) qs.set('artist', params.artist);
    return request<AlbumView>(`/api/album?${qs.toString()}`);
  },

  getTrackInfo: (videoId: string, title?: string, artist?: string) => {
    const qs = new URLSearchParams();
    if (title) qs.set('title', title);
    if (artist) qs.set('artist', artist);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request<TrackDetails>(
      `/api/track-info/${encodeURIComponent(videoId)}${suffix}`
    );
  },

  getStream: (
    videoId: string,
    refresh = false,
    title?: string,
    artist?: string,
    duration?: number
  ) => {
    const container = getPreferredAudioContainer();
    const qs = new URLSearchParams({ container });
    if (refresh) qs.set('refresh', 'true');
    if (title) qs.set('title', title);
    if (artist) qs.set('artist', artist);
    if (duration && duration > 0) qs.set('duration', String(Math.round(duration)));
    return request<StreamInfo>(
      `/api/stream/${encodeURIComponent(videoId)}?${qs.toString()}`
    );
  },

  getVideoStream: (videoId: string) =>
    request<{ videoId: string; videoUrl: string; expiresAt: number }>(
      `/api/video/${encodeURIComponent(videoId)}`
    ),

  getProxyVideoUrl: (videoId: string) =>
    appendTokenQuery(`${getApiBase()}/api/video/${encodeURIComponent(videoId)}/proxy`),

  getProxyStreamUrl: (
    videoId: string,
    refresh = false,
    forceContainer?: 'webm' | 'm4a',
    title?: string,
    artist?: string
  ) => {
    const container = forceContainer || getPreferredAudioContainer();
    const qs = new URLSearchParams({ container });
    if (refresh) qs.set('refresh', 'true');
    if (title) qs.set('title', title);
    if (artist) qs.set('artist', artist);
    return appendTokenQuery(
      `${getApiBase()}/api/stream/${encodeURIComponent(videoId)}/proxy?${qs.toString()}`
    );
  },

  getLyrics: (track: string, artist: string, duration?: number) => {
    const params = new URLSearchParams({ track, artist });
    if (duration && duration > 0) {
      params.set('duration', String(Math.round(duration)));
    }
    return request<LyricsResponse>(`/api/lyrics?${params.toString()}`);
  },

  // Likes
  getLikes: () => request<{ tracks: Track[] }>('/api/likes'),
  addLike: (track: Track) =>
    request<{ track: Track }>('/api/likes', {
      method: 'POST',
      body: JSON.stringify({
        videoId: track.videoId,
        title: track.title,
        artist: track.artist,
        album: track.album || '',
        thumbnail: track.thumbnail || '',
        duration: track.duration || 0,
      }),
    }),
  removeLike: (videoId: string) =>
    request<{ deleted: boolean }>(`/api/likes/${encodeURIComponent(videoId)}`, {
      method: 'DELETE',
    }),

  // Playlists
  getPlaylists: () => request<{ playlists: PlaylistSummary[] }>('/api/playlists'),
  createPlaylist: (name: string, description = '', syncToYtm = true) =>
    request<{ playlist: PlaylistDetail }>('/api/playlists', {
      method: 'POST',
      body: JSON.stringify({ name, description, syncToYtm }),
    }),
  getPlaylistDetail: (id: number) =>
    request<{ playlist: PlaylistDetail }>(`/api/playlists/${id}`),
  updatePlaylist: (id: number, name: string, description: string) =>
    request<{ playlist: PlaylistDetail }>(`/api/playlists/${id}`, {
      method: 'PUT',
      body: JSON.stringify({ name, description }),
    }),
  syncSinglePlaylistYtm: (id: number) =>
    request<{ playlist: PlaylistDetail; mode: 'pulled' | 'pushed' }>(
      `/api/playlists/${id}/sync-ytm`,
      { method: 'POST' }
    ),
  deletePlaylist: (id: number) =>
    request<{ deleted: boolean }>(`/api/playlists/${id}`, {
      method: 'DELETE',
    }),
  addTrackToPlaylist: (playlistId: number, track: Track) =>
    request<{ track: Track }>(`/api/playlists/${playlistId}/tracks`, {
      method: 'POST',
      body: JSON.stringify({
        videoId: track.videoId,
        title: track.title,
        artist: track.artist,
        album: track.album || '',
        thumbnail: track.thumbnail || '',
        duration: track.duration || 0,
      }),
    }),
  removeTrackFromPlaylist: (playlistId: number, trackRef: number | string) =>
    request<{ deleted: boolean }>(
      `/api/playlists/${playlistId}/tracks/${encodeURIComponent(String(trackRef))}`,
      { method: 'DELETE' }
    ),
  reorderPlaylistTracks: (playlistId: number, trackIds: number[]) =>
    request<{ playlist: PlaylistDetail }>(`/api/playlists/${playlistId}/tracks/reorder`, {
      method: 'PUT',
      body: JSON.stringify({ trackIds }),
    }),

  // History
  getHistory: (limit = 50) =>
    request<{ tracks: Track[]; synced?: boolean }>(`/api/history?limit=${limit}`),
  recordHistory: (track: Track) =>
    request<{ track: Track }>('/api/history', {
      method: 'POST',
      body: JSON.stringify({
        videoId: track.videoId,
        title: track.title,
        artist: track.artist,
        thumbnail: track.thumbnail || '',
      }),
    }),
  clearHistory: () =>
    request<{ cleared: boolean }>('/api/history', { method: 'DELETE' }),

  // YouTube Music Account Auth & Sync
  getAuthStatus: () => request<AuthStatus>('/api/auth/status'),
  loginWithHeaders: async (headersRaw: string) => {
    const res = await request<AuthStatus>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ headersRaw }),
    });
    if (res.authenticated) {
      saveYtmSessionRaw(headersRaw);
    }
    return res;
  },
  logoutAuth: async () => {
    clearGoogleOAuthToken();
    clearYtmSessionRaw();
    return request<AuthStatus>('/api/auth/logout', { method: 'POST' });
  },
  syncYtmLikes: () =>
    request<{ syncedCount: number; tracks: Track[] }>('/api/auth/sync-likes', {
      method: 'POST',
    }),
  syncYtmPlaylists: () =>
    request<{ syncedCount: number; playlists: PlaylistSummary[] }>(
      '/api/auth/sync-playlists',
      { method: 'POST' }
    ),
};
