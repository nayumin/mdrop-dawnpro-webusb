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
    dotClass: 'bg-action',
    subtitle: 'Lit',
  },
  'Temporarily Off': {
    dotClass: 'bg-action/45 ring-1 ring-action/55',
    subtitle: 'Dimmed',
  },
  Off: {
    dotClass: 'bg-led-off border border-line-strong',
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
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        {/* Gain Stage */}
        <section aria-labelledby="gain-heading" className="dp-card p-6">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Gauge className="h-4 w-4 text-action" aria-hidden="true" />
              <h2
                id="gain-heading"
                className="text-[15px] font-medium tracking-[-0.01em] text-ink"
              >
                Gain stage
              </h2>
            </div>
            <span className="font-mono text-[13px] text-action">{state.gain}</span>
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
                  className={`min-h-[44px] cursor-pointer rounded-lg border px-3.5 py-2.5 text-sm font-medium transition duration-150 disabled:cursor-not-allowed disabled:opacity-45 ${
                    selected
                      ? 'border-action bg-action/15 text-ink'
                      : 'border-line-strong bg-surface-subtle text-ink-secondary hover:border-ink/30 hover:text-ink'
                  }`}
                >
                  {option} Gain
                </button>
              );
            })}
          </div>
          <p className="mt-3 text-[13px] leading-relaxed text-muted">
            Switching gain re-reads hardware volume automatically.
          </p>
        </section>

        {/* LED Indicator */}
        <section aria-labelledby="led-heading" className="dp-card p-6">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Lightbulb className="h-4 w-4 text-action" aria-hidden="true" />
              <h2
                id="led-heading"
                className="text-[15px] font-medium tracking-[-0.01em] text-ink"
              >
                LED status
              </h2>
            </div>
            <span className="inline-flex items-center gap-2 font-mono text-[13px] text-ink-secondary">
              <span
                data-testid="led-indicator-dot"
                className={`h-2.5 w-2.5 rounded-full transition-colors ${activeLedMeta.dotClass}`}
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
                  className={`flex min-h-[44px] cursor-pointer flex-col items-center justify-center gap-1.5 rounded-lg border px-2 py-2.5 text-center transition duration-150 disabled:cursor-not-allowed disabled:opacity-45 ${
                    selected
                      ? 'border-action bg-action/15 text-ink'
                      : 'border-line-strong bg-surface-subtle text-ink-secondary hover:border-ink/30 hover:text-ink'
                  }`}
                >
                  <span
                    className={`h-2 w-2 rounded-full ${indicator.dotClass}`}
                    aria-hidden="true"
                  />
                  <span className="text-[13px] font-medium leading-tight">{option}</span>
                </button>
              );
            })}
          </div>
          <p className="mt-3 text-[13px] leading-relaxed text-muted">
            Status LED indicator: {activeLedMeta.subtitle.toLowerCase()}.
          </p>
        </section>
      </div>

      {/* DAC Digital Filter */}
      <section aria-labelledby="filter-heading" className="dp-card p-6">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sliders className="h-4 w-4 text-action" aria-hidden="true" />
            <h2
              id="filter-heading"
              className="text-[15px] font-medium tracking-[-0.01em] text-ink"
            >
              DAC digital filter
            </h2>
          </div>
          <span className="font-mono text-[13px] text-muted">CS43131 · 5 modes</span>
        </div>

        <div
          className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2"
          role="group"
          aria-label="DAC digital filter"
        >
          {FILTER_OPTIONS.map((filter) => {
            const selected = state.filter === filter;
            return (
              <button
                key={filter}
                type="button"
                aria-pressed={selected}
                disabled={disabled}
                onClick={() => onFilterChange(filter)}
                className={`min-h-[44px] cursor-pointer rounded-xl border p-3.5 text-left transition duration-150 disabled:cursor-not-allowed disabled:opacity-45 ${
                  selected
                    ? 'border-action bg-action/12 text-ink'
                    : 'border-line bg-surface-subtle text-ink hover:border-ink/25 hover:bg-surface-hover'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium">{filter}</span>
                  {selected && (
                    <span className="h-2 w-2 shrink-0 rounded-full bg-action" aria-hidden="true" />
                  )}
                </div>
                <p className="mt-1 text-[13px] leading-relaxed text-muted">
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
