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

export interface QuickSwitchesPanelProps {
  gain: GainMode;
  led: LedMode;
  disabled: boolean;
  onGainChange: (gain: GainMode) => void;
  onLedChange: (led: LedMode) => void;
}

export interface FilterPanelProps {
  filter: FilterMode;
  disabled: boolean;
  onFilterChange: (filter: FilterMode) => void;
}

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

const LED_INDICATOR_STYLES: Record<
  LedMode,
  { idleDotClass: string; selectedDotClass: string; subtitle: string }
> = {
  On: {
    idleDotClass: 'bg-accent',
    selectedDotClass: 'bg-action-ink',
    subtitle: 'Lit',
  },
  'Temporarily Off': {
    idleDotClass: 'bg-accent/55 ring-1 ring-accent',
    selectedDotClass: 'bg-accent ring-1 ring-action-ink',
    subtitle: 'Dimmed',
  },
  Off: {
    idleDotClass: 'bg-led-off border border-line-strong',
    selectedDotClass: 'bg-led-off border border-action-ink',
    subtitle: 'Off',
  },
};

export function QuickSwitchesPanel({
  gain,
  led,
  disabled,
  onGainChange,
  onLedChange,
}: QuickSwitchesPanelProps) {
  const activeLedMeta = LED_INDICATOR_STYLES[led];

  return (
    <div className="flex h-full flex-col justify-between gap-5">
      {/* Gain Stage */}
      <section aria-labelledby="gain-heading" className="dp-panel p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Gauge className="h-4 w-4 text-accent" aria-hidden="true" />
            <h2
              id="gain-heading"
              className="text-xl font-medium tracking-[-0.025em] text-ink"
            >
              Gain stage
            </h2>
          </div>
          <span className="font-mono text-xs whitespace-nowrap text-accent">{gain}</span>
        </div>

        <div className="mt-4 flex flex-wrap gap-2.5" role="group" aria-label="Gain mode">
          {GAIN_OPTIONS.map((option) => {
            const selected = gain === option;
            return (
              <button
                key={option}
                type="button"
                aria-pressed={selected}
                disabled={disabled}
                onClick={() => onGainChange(option)}
                className={`min-h-[44px] min-w-[7.5rem] flex-1 cursor-pointer whitespace-nowrap border px-4 py-2.5 text-sm transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-40 ${
                  selected
                    ? 'border-action bg-action font-semibold text-action-ink'
                    : 'border-line-strong bg-ground font-medium text-muted enabled:hover:border-ink enabled:hover:text-ink'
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

      {/* LED Status */}
      <section aria-labelledby="led-heading" className="dp-panel p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Lightbulb className="h-4 w-4 text-accent" aria-hidden="true" />
            <h2
              id="led-heading"
              className="text-xl font-medium tracking-[-0.025em] text-ink"
            >
              LED status
            </h2>
          </div>
          <span className="inline-flex shrink-0 items-center gap-2 whitespace-nowrap font-mono text-xs text-ink">
            <span
              data-testid="led-indicator-dot"
              className={`h-2.5 w-2.5 rounded-full transition-colors ${activeLedMeta.idleDotClass}`}
              aria-hidden="true"
            />
            {led}
          </span>
        </div>

        <div
          className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]"
          role="group"
          aria-label="LED mode"
        >
          {LED_OPTIONS.map((option) => {
            const selected = led === option;
            const indicator = LED_INDICATOR_STYLES[option];
            return (
              <button
                key={option}
                type="button"
                aria-pressed={selected}
                disabled={disabled}
                onClick={() => onLedChange(option)}
                className={`flex min-h-[44px] cursor-pointer items-center justify-center gap-2 whitespace-nowrap border px-3 py-2.5 text-[13px] transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-40 ${
                  selected
                    ? 'border-action bg-action font-semibold text-action-ink'
                    : 'border-line-strong bg-ground font-medium text-muted enabled:hover:border-ink enabled:hover:text-ink'
                }`}
              >
                <span
                  className={`h-2 w-2 shrink-0 rounded-full ${
                    selected ? indicator.selectedDotClass : indicator.idleDotClass
                  }`}
                  aria-hidden="true"
                />
                <span>{option}</span>
              </button>
            );
          })}
        </div>
        <p className="mt-3 text-[13px] leading-relaxed text-muted">
          Status LED indicator: {activeLedMeta.subtitle.toLowerCase()}.
        </p>
      </section>
    </div>
  );
}

export function FilterPanel({ filter, disabled, onFilterChange }: FilterPanelProps) {
  return (
    <section aria-labelledby="filter-heading" className="dp-panel flex h-full flex-col p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Sliders className="h-4 w-4 text-accent" aria-hidden="true" />
          <h2
            id="filter-heading"
            className="text-xl font-medium tracking-[-0.025em] text-ink"
          >
            DAC digital filter
          </h2>
        </div>
        <span className="font-mono text-xs text-muted">CS43131 · 5 modes</span>
      </div>

      <div
        className="mt-4 divide-y divide-line border-t border-line"
        role="group"
        aria-label="DAC digital filter"
      >
        {FILTER_OPTIONS.map((option) => {
          const selected = filter === option;
          return (
            <div key={option}>
              <button
                type="button"
                aria-pressed={selected}
                disabled={disabled}
                onClick={() => onFilterChange(option)}
                className={`flex min-h-[52px] w-full cursor-pointer items-center justify-between gap-4 border-l-2 px-3.5 py-3 text-left transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-40 ${
                  selected
                    ? 'border-accent bg-ground text-ink'
                    : 'border-transparent text-ink enabled:hover:bg-ground/60'
                }`}
              >
                <div className="min-w-0">
                  <span className="block text-sm font-medium">{option}</span>
                  <span className="mt-0.5 block text-[13px] leading-relaxed text-muted">
                    {FILTER_HINTS[option]}
                  </span>
                </div>
                <div className="flex shrink-0 items-center gap-2.5">
                  {selected && <span className="font-mono text-xs text-accent">Active</span>}
                  <span
                    className={`h-2.5 w-2.5 rounded-full ${
                      selected ? 'bg-accent' : 'border border-line-strong'
                    }`}
                    aria-hidden="true"
                  />
                </div>
              </button>
            </div>
          );
        })}
      </div>
    </section>
  );
}

export function ControlPanel({
  state,
  disabled,
  onGainChange,
  onFilterChange,
  onLedChange,
}: ControlPanelProps) {
  return (
    <div className="space-y-5">
      <QuickSwitchesPanel
        gain={state.gain}
        led={state.led}
        disabled={disabled}
        onGainChange={onGainChange}
        onLedChange={onLedChange}
      />
      <FilterPanel filter={state.filter} disabled={disabled} onFilterChange={onFilterChange} />
    </div>
  );
}
