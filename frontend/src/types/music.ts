export interface Track {
  id?: number;
  videoId: string;
  title: string;
  artist: string;
  artistId?: string;
  album?: string;
  albumId?: string;
  thumbnail: string;
  duration: number;
  views?: string;
  addedAt?: string;
  playedAt?: string;
  playedLabel?: string;
  source?: 'local' | 'ytmusic';
  position?: number;
  setVideoId?: string;
}

export interface AccountInfo {
  accountName: string;
  channelHandle?: string | null;
  accountPhotoUrl?: string | null;
}

export interface AuthStatus {
  authenticated: boolean;
  account: AccountInfo | null;
  authMethod?: 'google' | 'browser' | null;
  googleOAuthConfigured?: boolean;
  redirectUriHint?: string;
  expired?: boolean;
  error?: string;
}

export interface ServerInfo {
  status: string;
  version: string;
  port: number;
  lanUrls: string[];
  cloudMode?: boolean;
  passcodeRequired?: boolean;
  pwaBuilt: boolean;
  authenticated: boolean;
}

export interface HomeSection {
  title: string;
  tracks: Track[];
}

export interface HomeFeed {
  featured: Track | null;
  trending: Track[];
  sections: HomeSection[];
}

export interface StreamInfo {
  videoId: string;
  streamUrl: string;
  bitrate: number;
  format: string;
  codec: string;
  duration: number;
  expiresAt: number;
  isHls?: boolean;
  source?: string;
}

export interface LyricLine {
  time: number;
  text: string;
}

export interface LyricsResponse {
  synced: boolean;
  lines: LyricLine[];
  plainLyrics: string;
  trackName?: string;
  artistName?: string;
  source?: string;
}

export interface PlaylistSummary {
  id: number;
  name: string;
  description: string;
  ytmPlaylistId?: string | null;
  createdAt: string;
  trackCount: number;
  coverThumbnail: string;
}

export interface PlaylistDetail extends PlaylistSummary {
  tracks: Track[];
}

export interface AlbumView {
  albumId: string;
  title: string;
  type: string;
  artist: string;
  year: string;
  thumbnail: string;
  description: string;
  trackCount: number;
  durationText: string;
  tracks: Track[];
}

export interface ArtistBio {
  name: string;
  artistId: string;
  subscribers: string;
  views: string;
  description: string;
  thumbnail: string;
}

export interface CreditEntry {
  name: string;
  role: string;
}

export interface TrackDetails {
  videoId: string;
  title: string;
  album: string;
  albumId: string;
  year: string;
  aboutArtist: ArtistBio;
  credits: CreditEntry[];
  nextSuggestion: Track | null;
}

export type NavView =
  | { type: 'home' }
  | { type: 'explore' }
  | { type: 'trending' }
  | { type: 'library' }
  | { type: 'likes' }
  | { type: 'history' }
  | { type: 'search'; query: string }
  | { type: 'playlist'; playlistId: number }
  | {
      type: 'album';
      albumId?: string;
      videoId?: string;
      title?: string;
      artist?: string;
    };

export type ContextTab = 'details' | 'lyrics' | 'queue' | 'add';
export type RepeatMode = 'off' | 'all' | 'one';
