import React, { useState } from 'react';
import { KeyRound, Loader2, Lock } from 'lucide-react';
import { checkPasscodeStatus, setAppPasscode } from '../api/client';
import { Logo } from './Logo';

interface PasscodeGateProps {
  isLocked: boolean;
  onUnlocked: () => void;
}

export const PasscodeGate: React.FC<PasscodeGateProps> = ({ isLocked, onUnlocked }) => {
  const [pin, setPin] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isLocked) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pin.trim() || verifying) return;
    setVerifying(true);
    setError(null);
    try {
      const status = await checkPasscodeStatus(pin.trim());
      if (status.unlocked) {
        setAppPasscode(pin.trim());
        setPin('');
        onUnlocked();
      } else {
        setError('PIN salah. Masukkan APP_PASSCODE yang sesuai.');
      }
    } catch {
      setError('Tidak dapat memverifikasi PIN ke server.');
    } finally {
      setVerifying(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-[#09090B]/95 backdrop-blur-2xl p-5">
      <div className="glass-elevated w-full max-w-sm rounded-3xl p-6 shadow-2xl space-y-5 text-center">
        <div className="flex flex-col items-center gap-3">
          <Logo />
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500/15 border border-emerald-400/25">
            <Lock className="h-5 w-5 text-emerald-400" />
          </div>
          <div>
            <h2 className="text-base font-bold text-[#FAFAFA]">Private Cloud Space</h2>
            <p className="text-xs text-[#A1A1AA] mt-1">
              Masukkan PIN akses pribadi kamu untuk membuka MONOFLOW di perangkat ini.
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3 text-left">
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#A1A1AA] mb-1.5">
              PIN / Passcode
            </label>
            <input
              type="password"
              autoFocus
              required
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              placeholder="Masukkan APP_PASSCODE..."
              className="w-full rounded-xl bg-black/50 border border-white/[0.14] px-3.5 py-2.5 text-center text-sm tracking-widest text-[#FAFAFA] placeholder:tracking-normal placeholder-[#A1A1AA]/45 focus:outline-none focus:border-emerald-400/50 transition"
            />
          </div>

          {error && (
            <div className="rounded-xl bg-rose-500/10 border border-rose-400/25 px-3 py-2 text-xs text-rose-300 text-center">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={!pin.trim() || verifying}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#FAFAFA] py-2.5 text-xs font-semibold text-[#09090B] hover:bg-white/90 disabled:opacity-40 transition cursor-pointer"
          >
            {verifying ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Memverifikasi...</span>
              </>
            ) : (
              <>
                <KeyRound className="h-4 w-4" />
                <span>Buka MONOFLOW</span>
              </>
            )}
          </button>
        </form>
      </div>
    </div>
  );
};
