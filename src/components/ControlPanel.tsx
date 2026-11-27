import { Gauge, Lightbulb, Sliders } from 'lucide-react';
import {
  FILTER_OPTIONS,
  GAIN_OPTIONS,
  LED_OPTIONS,
  type DawnProState,
  type FilterMode,
  type GainMode,
  type LedMode,
} from '../protocol/constants';

export interface ControlPanelProps {
  state: DawnProState;
  disabled: boolean;
  onGainChange: (gain: GainMode) => void;
  onFilterChange: (filter: FilterMode) => void;
  onLedChange: (led: LedMode) => void;
}

const FILTER_HINTS: Record<FilterMode, string> = {
  'Fast Roll-Off Low Latency': 'Sharp high-frequency cutoff with minimal delay; crisp & neutral.',
  'Fast Roll-Off Phase Compensated': 'Sharp cutoff with linear phase alignment; accurate imaging.',
  'Slow Roll-Off Low Latency': 'Gentle treble roll-off with minimal delay; smooth & relaxed.',
  'Slow Roll-Off Phase Compensated': 'Gentle roll-off with linear phase; natural & airy decay.',
  'Non-Oversampling': 'Zero digital oversampling filter; direct & organic presentation.',
};

const LED_INDICATOR_STYLES: Record<LedMode, { dotClass: string; subtitle: string }> = {
  On: {
    dotClass: 'bg-cyan-400 shadow-[0_0_10px_rgba(34,211,238,0.9)]',
    subtitle: 'Lit',
  },
  'Temporarily Off': {
    dotClass: 'bg-cyan-400/35 ring-1 ring-cyan-400/40',
    subtitle: 'Dimmed',
  },
  Off: {
    dotClass: 'bg-slate-700 border border-white/15',
    subtitle: 'Off',
  },
};

export function ControlPanel({
  state,
  disabled,
  onGainChange,
  onFilterChange,
  onLedChange,
}: ControlPanelProps) {
  const activeLedMeta = LED_INDICATOR_STYLES[state.led];

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {/* Gain Stage */}
        <section
          aria-labelledby="gain-heading"
          className="rounded-2xl border border-white/10 bg-[#131720] p-5 shadow-[0_12px_40px_rgba(0,0,0,0.45)]"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Gauge className="h-4 w-4 text-cyan-300" aria-hidden="true" />
              <h2
                id="gain-heading"
                className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-300"
              >
                Gain Stage
              </h2>
            </div>
            <span className="font-mono text-xs text-cyan-300">{state.gain}</span>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-2.5" role="group" aria-label="Gain mode">
            {GAIN_OPTIONS.map((option) => {
              const selected = state.gain === option;
              return (
                <button
                  key={option}
                  type="button"
                  aria-pressed={selected}
                  disabled={disabled}
                  onClick={() => onGainChange(option)}
                  className={`rounded-xl border px-3.5 py-2.5 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-50 ${
                    selected
                      ? 'border-cyan-400/50 bg-cyan-500/15 text-cyan-100 shadow-[0_0_16px_rgba(34,211,238,0.14)]'
                      : 'border-white/10 bg-[#0d1017] text-slate-300 hover:border-white/20 hover:text-white'
                  }`}
                >
                  {option} Gain
                </button>
              );
            })}
          </div>
          <p className="mt-3 text-xs text-slate-400">
            Switching gain re-reads hardware volume automatically.
          </p>
        </section>

        {/* LED Indicator */}
        <section
          aria-labelledby="led-heading"
          className="rounded-2xl border border-white/10 bg-[#131720] p-5 shadow-[0_12px_40px_rgba(0,0,0,0.45)]"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Lightbulb className="h-4 w-4 text-cyan-300" aria-hidden="true" />
              <h2
                id="led-heading"
                className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-300"
              >
                LED Status
              </h2>
            </div>
            <span className="inline-flex items-center gap-2 font-mono text-xs text-slate-300">
              <span
                data-testid="led-indicator-dot"
                className={`h-2.5 w-2.5 rounded-full transition-all ${activeLedMeta.dotClass}`}
                aria-hidden="true"
              />
              {state.led}
            </span>
          </div>

          <div className="mt-4 grid grid-cols-3 gap-2" role="group" aria-label="LED mode">
            {LED_OPTIONS.map((option) => {
              const selected = state.led === option;
              const indicator = LED_INDICATOR_STYLES[option];
              return (
                <button
                  key={option}
                  type="button"
                  aria-pressed={selected}
                  disabled={disabled}
                  onClick={() => onLedChange(option)}
                  className={`flex flex-col items-center justify-center gap-1.5 rounded-xl border px-2 py-2.5 text-center transition disabled:cursor-not-allowed disabled:opacity-50 ${
                    selected
                      ? 'border-cyan-400/50 bg-cyan-500/15 text-cyan-100 shadow-[0_0_16px_rgba(34,211,238,0.14)]'
                      : 'border-white/10 bg-[#0d1017] text-slate-300 hover:border-white/20 hover:text-white'
                  }`}
                >
                  <span
                    className={`h-2 w-2 rounded-full ${indicator.dotClass}`}
                    aria-hidden="true"
                  />
                  <span className="text-xs font-medium leading-tight">{option}</span>
                </button>
              );
            })}
          </div>
          <p className="mt-3 text-xs text-slate-400">
            Status LED indicator: {activeLedMeta.subtitle.toLowerCase()}.
          </p>
        </section>
      </div>

      {/* DAC Digital Filter */}
      <section
        aria-labelledby="filter-heading"
        className="rounded-2xl border border-white/10 bg-[#131720] p-5 shadow-[0_12px_40px_rgba(0,0,0,0.45)]"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sliders className="h-4 w-4 text-cyan-300" aria-hidden="true" />
            <h2
              id="filter-heading"
              className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-300"
            >
              DAC Digital Filter
            </h2>
          </div>
          <span className="font-mono text-[11px] text-slate-400">CS43131 · 5 Modes</span>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2" role="group" aria-label="DAC digital filter">
          {FILTER_OPTIONS.map((filter) => {
            const selected = state.filter === filter;
            return (
              <button
                key={filter}
                type="button"
                aria-pressed={selected}
                disabled={disabled}
                onClick={() => onFilterChange(filter)}
                className={`rounded-xl border p-3.5 text-left transition disabled:cursor-not-allowed disabled:opacity-50 ${
                  selected
                    ? 'border-cyan-400/50 bg-cyan-500/12 text-white shadow-[0_0_18px_rgba(34,211,238,0.12)]'
                    : 'border-white/10 bg-[#0d1017] text-slate-200 hover:border-white/20 hover:bg-[#111520]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium">{filter}</span>
                  {selected && (
                    <span className="h-2 w-2 shrink-0 rounded-full bg-cyan-400 shadow-[0_0_8px_rgba(34,211,238,0.8)]" />
                  )}
                </div>
                <p className="mt-1 text-xs leading-relaxed text-slate-400">
                  {FILTER_HINTS[filter]}
                </p>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
