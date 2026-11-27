import type { KeyboardEvent } from 'react';
import { Minus, Plus, Volume2 } from 'lucide-react';
import { VOLUME_MAX, VOLUME_MIN } from '../protocol/constants';

export interface VolumeControlProps {
  volume: number;
  disabled: boolean;
  onChange: (level: number) => void;
}

const TOTAL_STEPS = VOLUME_MAX - VOLUME_MIN;
const SCALE_MARKS = [0, 15, 30, 45, 60] as const;

function clampVolume(level: number): number {
  if (!Number.isFinite(level)) {
    return VOLUME_MIN;
  }
  return Math.min(VOLUME_MAX, Math.max(VOLUME_MIN, Math.round(level)));
}

export function VolumeControl({ volume, disabled, onChange }: VolumeControlProps) {
  const safeVolume = clampVolume(volume);
  const ratio = (safeVolume - VOLUME_MIN) / TOTAL_STEPS;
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
      className="dp-card p-6 sm:p-7"
    >
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Volume2 className="h-4 w-4 text-action" aria-hidden="true" />
            <h2
              id="volume-control-heading"
              className="text-[15px] font-medium tracking-[-0.01em] text-ink"
            >
              Hardware volume
            </h2>
          </div>
          <p className="text-[13px] text-muted">
            60-step CS43131 hardware attenuator
          </p>
        </div>

        <div className="flex items-baseline gap-2.5">
          <output
            htmlFor="dawnpro-volume-slider"
            className="font-mono text-4xl font-medium tabular-nums tracking-[-0.04em] text-ink sm:text-5xl"
          >
            {safeVolume}
          </output>
          <span className="font-mono text-base tabular-nums text-muted">/ {VOLUME_MAX}</span>
          <span className="rounded-md border border-action/30 bg-action/12 px-2 py-0.5 font-mono text-[13px] tabular-nums text-action-soft">
            {percent}%
          </span>
        </div>
      </div>

      {/* 60-Step Calibrated Hardware Meter */}
      <div className="mt-6">
        <svg
          viewBox="0 0 600 40"
          preserveAspectRatio="none"
          className="h-10 w-full"
          aria-hidden="true"
        >
          {Array.from({ length: TOTAL_STEPS }, (_, index) => {
            const step = index + 1;
            const isMajor = index === 0 || step % 15 === 0;
            const isMid = step % 5 === 0;
            const height = isMajor ? 36 : isMid ? 30 : 24;
            const y = 40 - height;
            const isLit = index < safeVolume;
            return (
              <rect
                key={step}
                x={index * 10 + 3}
                y={y}
                width={4}
                height={height}
                fill={isLit ? 'var(--color-action)' : 'var(--color-line-strong)'}
              />
            );
          })}
        </svg>

        <div
          className="mt-2 flex items-center justify-between font-mono text-[13px] tabular-nums text-muted"
          aria-hidden="true"
        >
          {SCALE_MARKS.map((mark) => (
            <span key={mark}>{mark}</span>
          ))}
        </div>
      </div>

      {/* Accessible Slider & Step Controls */}
      <div className="mt-4 space-y-2.5">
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

        <p className="text-[13px] text-muted">
          Use slider, −/+ buttons, or Arrow, Page, Home, and End keys
        </p>
      </div>
    </section>
  );
}
