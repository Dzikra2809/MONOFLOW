interface YTPlayerInstance {
  loadVideoById: (videoId: string, startSeconds?: number) => void;
  playVideo: () => void;
  pauseVideo: () => void;
  stopVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead: boolean) => void;
  setVolume: (volume: number) => void;
  mute: () => void;
  unMute: () => void;
  getCurrentTime: () => number;
  getDuration: () => number;
  getPlayerState: () => number;
}

interface YTGlobal {
  Player: new (
    elementId: string,
    options: {
      height: string;
      width: string;
      videoId?: string;
      playerVars?: Record<string, number | string>;
      events?: {
        onReady?: () => void;
        onStateChange?: (event: { data: number }) => void;
        onError?: (event: { data: number }) => void;
      };
    }
  ) => YTPlayerInstance;
  PlayerState: {
    ENDED: number;
    PLAYING: number;
    PAUSED: number;
    BUFFERING: number;
    CUED: number;
  };
}

declare global {
  interface Window {
    YT?: YTGlobal;
    onYouTubeIframeAPIReady?: () => void;
  }
}

export interface YtFallbackCallbacks {
  onPlay: () => void;
  onPause: () => void;
  onBuffering: (buffering: boolean) => void;
  onTimeUpdate: (currentTime: number, duration: number) => void;
  onEnded: () => void;
  onError: () => void;
}

class YtFallbackAudioEngine {
  private player: YTPlayerInstance | null = null;
  private readyPromise: Promise<YTPlayerInstance> | null = null;
  private callbacks: YtFallbackCallbacks | null = null;
  private pollTimer: number | null = null;
  private active = false;

  public setCallbacks(cb: YtFallbackCallbacks) {
    this.callbacks = cb;
  }

  public isActive(): boolean {
    return this.active;
  }

  public isActuallyPlaying(): boolean {
    if (!this.active || !this.player) return false;
    try {
      return this.player.getPlayerState() === 1;
    } catch {
      return false;
    }
  }

  private loadApiScript(): Promise<void> {
    if (window.YT && window.YT.Player) {
      return Promise.resolve();
    }
    return new Promise((resolve, reject) => {
      const existing = document.getElementById('monoflow-yt-iframe-api');
      const prevReady = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => {
        if (prevReady) prevReady();
        resolve();
      };
      if (!existing) {
        const tag = document.createElement('script');
        tag.id = 'monoflow-yt-iframe-api';
        tag.src = 'https://www.youtube.com/iframe_api';
        tag.async = true;
        tag.onerror = () => reject(new Error('Failed to load YouTube IFrame API'));
        document.head.appendChild(tag);
      }
    });
  }

  private ensurePlayer(): Promise<YTPlayerInstance> {
    if (this.player) return Promise.resolve(this.player);
    if (this.readyPromise) return this.readyPromise;

    this.readyPromise = this.loadApiScript().then(
      () =>
        new Promise<YTPlayerInstance>((resolve, reject) => {
          let host = document.getElementById('monoflow-yt-audio-host');
          if (!host) {
            host = document.createElement('div');
            host.id = 'monoflow-yt-audio-host';
            host.style.position = 'fixed';
            host.style.left = '-9999px';
            host.style.bottom = '0';
            host.style.width = '1px';
            host.style.height = '1px';
            host.style.opacity = '0.01';
            host.style.pointerEvents = 'none';
            const inner = document.createElement('div');
            inner.id = 'monoflow-yt-audio-player';
            host.appendChild(inner);
            document.body.appendChild(host);
          }

          if (!window.YT || !window.YT.Player) {
            reject(new Error('YouTube Player unavailable'));
            return;
          }

          const instance = new window.YT.Player('monoflow-yt-audio-player', {
            height: '1',
            width: '1',
            playerVars: {
              autoplay: 1,
              controls: 0,
              disablekb: 1,
              fs: 0,
              playsinline: 1,
              rel: 0,
              origin: window.location.origin,
            },
            events: {
              onReady: () => {
                this.player = instance;
                resolve(instance);
              },
              onStateChange: (ev) => {
                if (!this.active || !this.callbacks) return;
                const st = ev.data;
                if (st === 1) {
                  // PLAYING
                  this.callbacks.onBuffering(false);
                  this.callbacks.onPlay();
                  this.startPolling();
                } else if (st === 2) {
                  // PAUSED
                  this.callbacks.onPause();
                  this.stopPolling();
                } else if (st === 3) {
                  // BUFFERING
                  this.callbacks.onBuffering(true);
                } else if (st === 0) {
                  // ENDED
                  this.stopPolling();
                  this.callbacks.onEnded();
                }
              },
              onError: () => {
                if (!this.active) return;
                this.stopPolling();
                this.callbacks?.onError();
              },
            },
          });
        })
    );

    return this.readyPromise;
  }

  private startPolling() {
    this.stopPolling();
    this.pollTimer = window.setInterval(() => {
      if (!this.active || !this.player || !this.callbacks) return;
      try {
        const cur = this.player.getCurrentTime() || 0;
        const dur = this.player.getDuration() || 0;
        this.callbacks.onTimeUpdate(cur, dur);
      } catch {
        // ignore
      }
    }, 150);
  }

  private stopPolling() {
    if (this.pollTimer !== null) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
  }

  public async loadAndPlay(videoId: string, volume0to1: number, muted: boolean): Promise<void> {
    const p = await this.ensurePlayer();
    this.active = true;
    this.setVolume(volume0to1, muted);
    p.loadVideoById(videoId, 0);
    p.playVideo();
  }

  public play() {
    if (!this.active || !this.player) return;
    this.player.playVideo();
  }

  public pause() {
    if (!this.active || !this.player) return;
    this.player.pauseVideo();
  }

  public stop() {
    this.active = false;
    this.stopPolling();
    if (this.player) {
      try {
        this.player.stopVideo();
      } catch {
        // ignore
      }
    }
  }

  public seekTo(seconds: number) {
    if (!this.active || !this.player) return;
    this.player.seekTo(seconds, true);
  }

  public setVolume(volume0to1: number, muted: boolean) {
    if (!this.player) return;
    try {
      this.player.setVolume(Math.round(Math.max(0, Math.min(1, volume0to1)) * 100));
      if (muted || volume0to1 === 0) {
        this.player.mute();
      } else {
        this.player.unMute();
      }
    } catch {
      // ignore
    }
  }
}

export const ytFallbackEngine = new YtFallbackAudioEngine();
