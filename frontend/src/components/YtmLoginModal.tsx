import React, { useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  Loader2,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { getGoogleLoginUrl, saveGoogleOAuthToken } from '../api/client';
import type { AuthStatus } from '../types/music';
import { Logo } from './Logo';

interface YtmLoginModalProps {
  isOpen: boolean;
  authStatus: AuthStatus;
  onClose: () => void;
  onLogin: (headersRaw: string, syncLikes: boolean) => Promise<void>;
  onGoogleLoginSuccess: () => Promise<void>;
}

const GoogleMark: React.FC = () => (
  <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
    <path
      fill="#4285F4"
      d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
    />
    <path
      fill="#34A853"
      d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
    />
    <path
      fill="#FBBC05"
      d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
    />
    <path
      fill="#EA4335"
      d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
    />
  </svg>
);

export const YtmLoginModal: React.FC<YtmLoginModalProps> = ({
  isOpen,
  authStatus,
  onClose,
  onLogin,
  onGoogleLoginSuccess,
}) => {
  const [waitingGoogle, setWaitingGoogle] = useState(false);
  const [showSetupGuide, setShowSetupGuide] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [copiedUri, setCopiedUri] = useState(false);

  const [headersRaw, setHeadersRaw] = useState('');
  const [syncLikes, setSyncLikes] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const callbackUri =
    authStatus.redirectUriHint ||
    (typeof window !== 'undefined'
      ? `${window.location.origin}/api/auth/google/callback`
      : '');

  useEffect(() => {
    if (!isOpen) {
      setWaitingGoogle(false);
      setError(null);
      return;
    }

    const handleMessage = async (event: MessageEvent) => {
      if (event.data?.type === 'monoflow:oauth-success' && event.data?.token) {
        saveGoogleOAuthToken(String(event.data.token));
        setWaitingGoogle(false);
        await onGoogleLoginSuccess();
        onClose();
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [isOpen, onClose, onGoogleLoginSuccess]);

  if (!isOpen) return null;

  const handleContinueWithGoogle = () => {
    setError(null);
    if (authStatus.googleOAuthConfigured === false) {
      setShowSetupGuide(true);
      return;
    }

    const isMobile =
      typeof window !== 'undefined' &&
      (/iPhone|iPad|iPod|Android/i.test(navigator.userAgent) || window.innerWidth < 768);

    if (isMobile) {
      window.location.href = getGoogleLoginUrl('redirect');
      return;
    }

    setWaitingGoogle(true);
    const width = 500;
    const height = 640;
    const left = window.screenX + Math.max(0, (window.outerWidth - width) / 2);
    const top = window.screenY + Math.max(0, (window.outerHeight - height) / 2);
    const popup = window.open(
      getGoogleLoginUrl('popup'),
      'monoflow_google_signin',
      `width=${width},height=${height},left=${left},top=${top},resizable=yes,scrollbars=yes`
    );

    if (!popup) {
      window.location.href = getGoogleLoginUrl('redirect');
      return;
    }

    const checkClosed = window.setInterval(() => {
      if (popup.closed) {
        window.clearInterval(checkClosed);
        setWaitingGoogle(false);
      }
    }, 600);
  };

  const handleCopyUri = async () => {
    try {
      await navigator.clipboard.writeText(callbackUri);
      setCopiedUri(true);
      setTimeout(() => setCopiedUri(false), 2000);
    } catch {
      // ignore
    }
  };

  const handleAdvancedSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!headersRaw.trim() || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      await onLogin(headersRaw.trim(), syncLikes);
      setHeadersRaw('');
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to verify YouTube Music session headers.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-md p-4"
      onClick={onClose}
    >
      <div
        className="glass-elevated relative w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-3xl p-6 sm:p-7 shadow-[0_28px_80px_rgba(0,0,0,0.85)]"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          className="absolute right-4 top-4 rounded-full p-2 text-[#A1A1AA] hover:bg-white/[0.08] hover:text-white transition cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>

        {/* Brand Header */}
        <div className="flex flex-col items-center text-center pt-1 pb-5">
          <div className="mb-3">
            <Logo />
          </div>
          <h2 className="text-xl font-bold tracking-tight text-[#FAFAFA]">
            Sign in to MONOFLOW
          </h2>
          <p className="mt-1.5 text-xs leading-relaxed text-[#A1A1AA] max-w-xs">
            Hubungkan akun Google kamu untuk menyinkronkan Liked Songs, Playlist, dan riwayat dengar secara otomatis.
          </p>
        </div>

        {/* Primary 1-Click Google OAuth Button */}
        <div className="space-y-3">
          <button
            type="button"
            disabled={waitingGoogle}
            onClick={handleContinueWithGoogle}
            className="flex w-full items-center justify-center gap-3 rounded-2xl bg-[#FAFAFA] px-4 py-3 text-sm font-semibold text-[#09090B] shadow-lg hover:bg-white/90 active:scale-[0.99] disabled:opacity-60 transition cursor-pointer"
          >
            {waitingGoogle ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin text-[#09090B]" />
                <span>Menunggu konfirmasi Google...</span>
              </>
            ) : (
              <>
                <GoogleMark />
                <span>Continue with Google</span>
              </>
            )}
          </button>

          {/* Feature Pills */}
          <div className="grid grid-cols-3 gap-2 pt-1 text-center">
            {[
              'Liked Songs',
              'YTM Playlists',
              'Personal Feed',
            ].map((label) => (
              <div
                key={label}
                className="flex items-center justify-center gap-1 rounded-xl bg-white/[0.03] border border-white/[0.07] py-1.5 px-2 text-[11px] font-medium text-[#A1A1AA]"
              >
                <Sparkles className="h-3 w-3 text-emerald-400 shrink-0" />
                <span className="truncate">{label}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Admin One-Time Google OAuth Setup Helper (shown only if GOOGLE_CLIENT_ID is not configured yet) */}
        {(showSetupGuide || authStatus.googleOAuthConfigured === false) && (
          <div className="mt-4 rounded-2xl bg-amber-500/[0.08] border border-amber-400/25 p-4 text-xs space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-amber-200">
                Setup 1x Admin: Aktifkan Google Sign-In
              </span>
              <a
                href="https://console.cloud.google.com/apis/credentials"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-400 hover:underline"
              >
                <span>Google Cloud</span>
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>
            <ol className="list-decimal list-inside space-y-1 text-[11px] text-[#FAFAFA]/85 leading-relaxed">
              <li>
                Di Google Cloud Console, aktifkan <strong>YouTube Data API v3</strong>.
              </li>
              <li>
                Buat <strong>OAuth client ID → Web application</strong>, lalu masukkan Redirect URI ini:
              </li>
            </ol>
            <div className="flex items-center justify-between gap-2 rounded-xl bg-black/45 border border-white/[0.1] px-2.5 py-1.5">
              <code className="font-mono-tabular text-[10px] text-emerald-300 truncate">
                {callbackUri}
              </code>
              <button
                type="button"
                onClick={handleCopyUri}
                className="inline-flex items-center gap-1 rounded-lg bg-white/[0.08] px-2 py-1 text-[10px] font-medium text-white hover:bg-white/[0.14] shrink-0 cursor-pointer"
              >
                {copiedUri ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                <span>{copiedUri ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
            <p className="text-[11px] text-[#FAFAFA]/80 leading-relaxed">
              3. Simpan <code>GOOGLE_CLIENT_ID</code> &amp; <code>GOOGLE_CLIENT_SECRET</code> ke <strong>Vercel → Settings → Environment Variables</strong> lalu Redeploy.
            </p>
          </div>
        )}

        {error && (
          <div className="mt-4 rounded-xl bg-rose-500/10 border border-rose-400/25 px-3.5 py-2.5 text-xs text-rose-300">
            {error}
          </div>
        )}

        {/* Collapsible Developer Fallback (hidden by default so regular users never see cURL) */}
        <div className="mt-5 border-t border-white/[0.08] pt-3">
          <button
            type="button"
            onClick={() => setShowAdvanced((v) => !v)}
            className="flex w-full items-center justify-between text-[11px] font-medium text-[#A1A1AA]/80 hover:text-[#FAFAFA] transition cursor-pointer py-1"
          >
            <span className="flex items-center gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
              <span>Opsi Lanjutan (Token Sesi Browser Manual)</span>
            </span>
            {showAdvanced ? (
              <ChevronUp className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
          </button>

          {showAdvanced && (
            <form onSubmit={handleAdvancedSubmit} className="mt-3 space-y-3">
              <textarea
                rows={4}
                required
                value={headersRaw}
                onChange={(e) => setHeadersRaw(e.target.value)}
                placeholder="Paste cURL atau Request Headers dari music.youtube.com..."
                className="w-full resize-none rounded-xl bg-black/40 border border-white/[0.1] p-2.5 font-mono-tabular text-[11px] text-[#FAFAFA] placeholder-[#A1A1AA]/45 focus:outline-none focus:border-white/30 transition"
              />
              <label className="flex items-center gap-2 text-[11px] text-[#A1A1AA] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={syncLikes}
                  onChange={(e) => setSyncLikes(e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-white/20 bg-white/10 accent-emerald-400"
                />
                <span>Sekalian impor Liked Songs &amp; Playlist</span>
              </label>
              <button
                type="submit"
                disabled={!headersRaw.trim() || submitting}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-white/[0.1] hover:bg-white/[0.16] border border-white/[0.12] px-4 py-2 text-xs font-semibold text-[#FAFAFA] disabled:opacity-40 transition cursor-pointer"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>Memverifikasi...</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                    <span>Hubungkan Sesi Manual</span>
                  </>
                )}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
