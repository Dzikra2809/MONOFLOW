import React, { useEffect, useRef, useState } from 'react';
import { Check, Clock, Moon, Plus, X } from 'lucide-react';

export type SleepTimerMode =
  | { type: 'off' }
  | { type: 'end_of_track' }
  | { type: 'countdown'; endsAt: number; durationMinutes: number };

interface SleepTimerMenuProps {
  sleepTimer: SleepTimerMode;
  remainingSeconds: number | null;
  onSelectMinutes: (minutes: number) => void;
  onSelectEndOfTrack: () => void;
  onExtendMinutes: (minutes: number) => void;
  onCancel: () => void;
  variant?: 'desktop' | 'mobile';
  hasCurrentTrack?: boolean;
}

const PRESET_OPTIONS: { label: string; minutes: number }[] = [
  { label: '5 menit', minutes: 5 },
  { label: '10 menit', minutes: 10 },
  { label: '15 menit', minutes: 15 },
  { label: '30 menit', minutes: 30 },
  { label: '45 menit', minutes: 45 },
  { label: '1 jam', minutes: 60 },
];

export function formatSleepCountdown(totalSeconds: number): string {
  const safe = Math.max(0, Math.ceil(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export const SleepTimerMenu: React.FC<SleepTimerMenuProps> = ({
  sleepTimer,
  remainingSeconds,
  onSelectMinutes,
  onSelectEndOfTrack,
  onExtendMinutes,
  onCancel,
  variant = 'desktop',
  hasCurrentTrack = false,
}) => {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const isActive = sleepTimer.type !== 'off';

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent | TouchEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [open]);

  const badgeLabel =
    sleepTimer.type === 'end_of_track'
      ? 'Akhir lagu'
      : sleepTimer.type === 'countdown' && remainingSeconds !== null
      ? formatSleepCountdown(remainingSeconds)
      : null;

  return (
    <div ref={containerRef} className="relative">
      {variant === 'mobile' ? (
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          title="Pengatur Waktu Tidur (Sleep Timer)"
          className={`inline-flex h-9 items-center gap-1.5 rounded-full px-2.5 text-[11px] font-semibold border transition cursor-pointer ${
            isActive
              ? 'bg-indigo-500/25 border-indigo-400/45 text-indigo-200 shadow-[0_0_16px_rgba(129,140,248,0.25)]'
              : 'bg-white/[0.08] border-white/[0.1] text-[#A1A1AA] hover:text-white'
          }`}
        >
          <Moon className={`h-3.5 w-3.5 ${isActive ? 'fill-current text-indigo-300' : ''}`} />
          {badgeLabel && <span className="font-mono-tabular text-[10px]">{badgeLabel}</span>}
        </button>
      ) : (
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          title={
            isActive
              ? `Pengatur Tidur Aktif (${badgeLabel || ''})`
              : 'Pengatur Waktu Tidur (Sleep Timer)'
          }
          className={`inline-flex h-7 items-center gap-1 rounded-lg px-2 text-[11px] font-medium transition cursor-pointer ${
            isActive
              ? 'bg-indigo-500/20 text-indigo-200 border border-indigo-400/35'
              : 'text-[#A1A1AA] hover:text-white hover:bg-white/[0.08]'
          }`}
        >
          <Moon className={`h-3.5 w-3.5 ${isActive ? 'fill-current text-indigo-300' : ''}`} />
          {badgeLabel && (
            <span className="font-mono-tabular text-[10px] text-indigo-200">{badgeLabel}</span>
          )}
        </button>
      )}

      {open && (
        <div
          className={`z-50 w-60 rounded-2xl border border-white/[0.14] bg-[#121218]/95 backdrop-blur-2xl p-2 shadow-[0_24px_60px_rgba(0,0,0,0.8)] text-left ${
            variant === 'mobile'
              ? 'fixed right-4 top-16'
              : 'absolute bottom-full right-0 mb-2.5'
          }`}
        >
          <div className="flex items-center justify-between px-2.5 py-1.5 border-b border-white/[0.08]">
            <div className="flex items-center gap-1.5">
              <Moon className="h-3.5 w-3.5 text-indigo-300" />
              <span className="text-xs font-semibold text-[#FAFAFA]">Pengatur Tidur</span>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded-lg p-1 text-[#A1A1AA] hover:text-white hover:bg-white/[0.08] cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          {isActive && (
            <div className="mt-1.5 mb-1 rounded-xl bg-indigo-500/15 border border-indigo-400/25 px-2.5 py-2">
              <div className="flex items-center justify-between text-[11px] text-indigo-200">
                <span className="flex items-center gap-1 font-medium">
                  <Clock className="h-3 w-3 text-indigo-300" />
                  {sleepTimer.type === 'end_of_track'
                    ? 'Berhenti di akhir lagu'
                    : 'Musik berhenti dalam'}
                </span>
                {sleepTimer.type === 'countdown' && remainingSeconds !== null && (
                  <span className="font-mono-tabular font-bold text-indigo-100">
                    {formatSleepCountdown(remainingSeconds)}
                  </span>
                )}
              </div>
              <div className="mt-2 flex items-center gap-1.5">
                {sleepTimer.type === 'countdown' && (
                  <button
                    type="button"
                    onClick={() => onExtendMinutes(5)}
                    className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] py-1 text-[11px] font-medium text-[#FAFAFA] transition cursor-pointer"
                  >
                    <Plus className="h-3 w-3" />
                    <span>5 mnt</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    onCancel();
                    setOpen(false);
                  }}
                  className="inline-flex flex-1 items-center justify-center rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/25 py-1 text-[11px] font-semibold text-rose-200 transition cursor-pointer"
                >
                  Matikan
                </button>
              </div>
            </div>
          )}

          <div className="mt-1 space-y-0.5">
            {PRESET_OPTIONS.map((opt) => {
              const selected =
                sleepTimer.type === 'countdown' && sleepTimer.durationMinutes === opt.minutes;
              return (
                <button
                  key={opt.minutes}
                  type="button"
                  onClick={() => {
                    onSelectMinutes(opt.minutes);
                    setOpen(false);
                  }}
                  className={`flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-xs font-medium transition cursor-pointer ${
                    selected
                      ? 'bg-indigo-500/20 text-indigo-200'
                      : 'text-[#E4E4E7] hover:bg-white/[0.08]'
                  }`}
                >
                  <span>{opt.label}</span>
                  {selected && <Check className="h-3.5 w-3.5 text-indigo-300" />}
                </button>
              );
            })}

            <button
              type="button"
              disabled={!hasCurrentTrack}
              onClick={() => {
                onSelectEndOfTrack();
                setOpen(false);
              }}
              className={`flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-xs font-medium transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                sleepTimer.type === 'end_of_track'
                  ? 'bg-indigo-500/20 text-indigo-200'
                  : 'text-[#E4E4E7] hover:bg-white/[0.08]'
              }`}
            >
              <span>Akhir lagu</span>
              {sleepTimer.type === 'end_of_track' && (
                <Check className="h-3.5 w-3.5 text-indigo-300" />
              )}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
