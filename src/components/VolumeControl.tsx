import type { KeyboardEvent } from 'react';
import { Minus, Plus, Volume2 } from 'lucide-react';
import { VOLUME_MAX, VOLUME_MIN } from '../protocol/constants';

export interface VolumeControlProps {
  volume: number;
  disabled: boolean;
  onChange: (level: number) => void;
}

const ARC_RADIUS = 84;
const ARC_CIRCUMFERENCE = 2 * Math.PI * ARC_RADIUS;
const ARC_SWEEP = 270;
const ARC_LENGTH = ARC_CIRCUMFERENCE * (ARC_SWEEP / 360);

function clampVolume(level: number): number {
  if (!Number.isFinite(level)) {
    return VOLUME_MIN;
  }
  return Math.min(VOLUME_MAX, Math.max(VOLUME_MIN, Math.round(level)));
}

export function VolumeControl({ volume, disabled, onChange }: VolumeControlProps) {
  const safeVolume = clampVolume(volume);
  const ratio = (safeVolume - VOLUME_MIN) / (VOLUME_MAX - VOLUME_MIN);
  const filledLength = ARC_LENGTH * ratio;
  const percent = Math.round(ratio * 100);

  const handleStep = (delta: number) => {
    if (disabled) {
      return;
    }
    const next = clampVolume(safeVolume + delta);
    if (next !== safeVolume) {
      onChange(next);
    }
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (disabled) {
      return;
    }

    let next: number | null = null;
    switch (event.key) {
      case 'ArrowUp':
      case 'ArrowRight':
        next = clampVolume(safeVolume + 1);
        break;
      case 'ArrowDown':
      case 'ArrowLeft':
        next = clampVolume(safeVolume - 1);
        break;
      case 'PageUp':
        next = clampVolume(safeVolume + 5);
        break;
      case 'PageDown':
        next = clampVolume(safeVolume - 5);
        break;
      case 'Home':
        next = VOLUME_MIN;
        break;
      case 'End':
        next = VOLUME_MAX;
        break;
      default:
        break;
    }

    if (next !== null) {
      event.preventDefault();
      if (next !== safeVolume) {
        onChange(next);
      }
    }
  };

  return (
    <section
      aria-labelledby="volume-control-heading"
      className="flex flex-col justify-between rounded-2xl border border-white/10 bg-[#131720] p-5 shadow-[0_12px_40px_rgba(0,0,0,0.45)] sm:p-6"
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Volume2 className="h-4 w-4 text-cyan-300" aria-hidden="true" />
          <h2
            id="volume-control-heading"
            className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-300"
          >
            Hardware Volume
          </h2>
        </div>
        <span className="rounded-md border border-white/10 bg-[#0b0d12] px-2 py-0.5 font-mono text-[11px] text-slate-400">
          {percent}% · {VOLUME_MIN}–{VOLUME_MAX}
        </span>
      </div>

      {/* Rotary Arc Gauge */}
      <div className="my-5 flex items-center justify-center">
        <div className="relative flex h-52 w-52 items-center justify-center rounded-full border border-white/10 bg-gradient-to-b from-[#191f2c] to-[#0d1017] shadow-[inset_0_2px_12px_rgba(255,255,255,0.04),0_14px_30px_rgba(0,0,0,0.5)]">
          <svg
            viewBox="0 0 200 200"
            className="h-full w-full -rotate-[225deg]"
            aria-hidden="true"
          >
            <circle
              cx="100"
              cy="100"
              r={ARC_RADIUS}
              fill="none"
              stroke="rgba(255,255,255,0.08)"
              strokeWidth="10"
              strokeLinecap="round"
              strokeDasharray={`${ARC_LENGTH} ${ARC_CIRCUMFERENCE}`}
            />
            <circle
              cx="100"
              cy="100"
              r={ARC_RADIUS}
              fill="none"
              stroke="#22d3ee"
              strokeWidth="10"
              strokeLinecap="round"
              strokeDasharray={`${filledLength} ${ARC_CIRCUMFERENCE}`}
              className="transition-[stroke-dasharray] duration-100"
            />
          </svg>

          <div className="absolute inset-6 flex flex-col items-center justify-center rounded-full border border-white/10 bg-[#0b0d12]/90 shadow-inner">
            <span className="text-[10px] font-semibold uppercase tracking-[0.2em] text-slate-500">
              Level
            </span>
            <output
              htmlFor="dawnpro-volume-slider"
              className="mt-0.5 font-mono text-5xl font-semibold tabular-nums tracking-tight text-[#f1f5f9]"
            >
              {safeVolume}
            </output>
            <span className="mt-1 font-mono text-xs text-slate-400">/ {VOLUME_MAX}</span>
          </div>
        </div>
      </div>

      {/* Accessible Slider & Step Controls */}
      <div className="space-y-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => handleStep(-1)}
            disabled={disabled || safeVolume <= VOLUME_MIN}
            aria-label="Decrease volume"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-[#1a202c] text-slate-200 transition hover:border-cyan-400/40 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Minus className="h-4 w-4" />
          </button>

          <input
            id="dawnpro-volume-slider"
            type="range"
            min={VOLUME_MIN}
            max={VOLUME_MAX}
            step={1}
            value={safeVolume}
            disabled={disabled}
            aria-label="Hardware volume"
            onChange={(e) => onChange(clampVolume(Number(e.target.value)))}
            onKeyDown={handleKeyDown}
            className="h-2 w-full cursor-pointer appearance-none rounded-full bg-[#0b0d12] accent-cyan-400 disabled:cursor-not-allowed disabled:opacity-50"
          />

          <button
            type="button"
            onClick={() => handleStep(1)}
            disabled={disabled || safeVolume >= VOLUME_MAX}
            aria-label="Increase volume"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-[#1a202c] text-slate-200 transition hover:border-cyan-400/40 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Plus className="h-4 w-4" />
          </button>
        </div>

        <p className="text-center text-[11px] text-slate-500">
          Use slider, −/+ buttons, or Arrow / Home / End keys
        </p>
      </div>
    </section>
  );
}
