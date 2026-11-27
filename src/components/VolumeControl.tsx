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
      className="dp-card flex h-full flex-col justify-between p-6"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Volume2 className="h-4 w-4 text-action" aria-hidden="true" />
          <h2
            id="volume-control-heading"
            className="text-[15px] font-medium tracking-[-0.01em] text-ink"
          >
            Hardware volume
          </h2>
        </div>
        <span className="font-mono text-[13px] tabular-nums text-muted">
          {percent}% · {VOLUME_MIN}–{VOLUME_MAX}
        </span>
      </div>

      {/* Architectural 270° Rotary Arc */}
      <div className="my-6 flex items-center justify-center">
        <div className="relative flex h-52 w-52 items-center justify-center">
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
              stroke="var(--color-line)"
              strokeWidth="7"
              strokeLinecap="round"
              strokeDasharray={`${ARC_LENGTH} ${ARC_CIRCUMFERENCE}`}
            />
            <circle
              cx="100"
              cy="100"
              r={ARC_RADIUS}
              fill="none"
              stroke="var(--color-action)"
              strokeWidth="7"
              strokeLinecap="round"
              strokeDasharray={`${filledLength} ${ARC_CIRCUMFERENCE}`}
              className="transition-[stroke-dasharray] duration-100 motion-reduce:transition-none"
            />
          </svg>

          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="text-[13px] font-medium text-muted">Level</span>
            <output
              htmlFor="dawnpro-volume-slider"
              className="mt-0.5 font-mono text-5xl font-medium tabular-nums tracking-[-0.04em] text-ink"
            >
              {safeVolume}
            </output>
            <span className="mt-1 font-mono text-[13px] text-muted">/ {VOLUME_MAX}</span>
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
            className="dp-btn dp-btn-secondary h-11 w-11 shrink-0 p-0"
          >
            <Minus className="h-4 w-4" aria-hidden="true" />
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
            className="dawnpro-slider h-11 w-full cursor-pointer rounded-full bg-transparent disabled:cursor-not-allowed disabled:opacity-45"
          />

          <button
            type="button"
            onClick={() => handleStep(1)}
            disabled={disabled || safeVolume >= VOLUME_MAX}
            aria-label="Increase volume"
            className="dp-btn dp-btn-secondary h-11 w-11 shrink-0 p-0"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <p className="text-center text-[13px] text-muted">
          Slider, −/+ buttons, or Arrow, Page, Home, and End keys
        </p>
      </div>
    </section>
  );
}
