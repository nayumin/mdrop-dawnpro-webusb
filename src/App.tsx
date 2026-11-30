import { useState } from 'react';
import { AlertCircle, ArrowRight, ArrowUpRight, HelpCircle, X } from 'lucide-react';
import { FilterPanel, QuickSwitchesPanel } from './components/ControlPanel';
import {
  DisclaimerModal,
  SOURCE_REPO_URL,
  hasAcknowledgedDisclaimer,
  persistDisclaimerAcknowledgment,
} from './components/DisclaimerModal';
import { HeaderBar } from './components/HeaderBar';
import { PresetsPanel } from './components/PresetsPanel';
import { SetupHelpModal } from './components/SetupHelpModal';
import { VolumeControl } from './components/VolumeControl';
import { useDawnPro } from './hooks/useDawnPro';
import { useMotionPreference } from './hooks/useMotionPreference';
import type { UsbTransport } from './protocol/transport';

export interface AppProps {
  usbOverride?: USB;
  createTransport?: (device: USBDevice) => UsbTransport;
  delayMs?: number;
  connectTimeoutMs?: number;
  isWindows?: boolean;
}

export default function App(props: AppProps) {
  const dawnPro = useDawnPro(
    'usbOverride' in props
      ? {
          usb: props.usbOverride,
          createTransport: props.createTransport,
          delayMs: props.delayMs,
          connectTimeoutMs: props.connectTimeoutMs,
          isWindows: props.isWindows,
        }
      : {
          createTransport: props.createTransport,
          delayMs: props.delayMs,
          connectTimeoutMs: props.connectTimeoutMs,
          isWindows: props.isWindows,
        }
  );

  const {
    status,
    deviceName,
    isBusy,
    isSyncing,
    state,
    error,
    showSetupHelp,
    setShowSetupHelp,
    clearError,
    connect,
    disconnect,
    sync,
    setVolume,
    setGain,
    setFilter,
    setLed,
    presets,
    saveCurrentAsPreset,
    applyPreset,
    renamePresetById,
    deletePresetById,
    exportPresets,
    importPresets,
  } = dawnPro;

  const { motionEnabled, reducedByDevice, toggleMotion } = useMotionPreference();

  const [disclaimerAcknowledged, setDisclaimerAcknowledged] = useState<boolean>(() =>
    hasAcknowledgedDisclaimer()
  );
  const [showDisclaimer, setShowDisclaimer] = useState<boolean>(
    () => !hasAcknowledgedDisclaimer()
  );

  const handleAcceptDisclaimer = () => {
    persistDisclaimerAcknowledgment();
    setDisclaimerAcknowledged(true);
    setShowDisclaimer(false);
  };

  const renderPresetsPanel = () => (
    <PresetsPanel
      presets={presets}
      connected={status === 'connected'}
      isBusy={isBusy}
      onSaveCurrent={saveCurrentAsPreset}
      onApply={applyPreset}
      onRename={renamePresetById}
      onDelete={deletePresetById}
      onExport={exportPresets}
      onImport={importPresets}
    />
  );

  return (
    <div className="flex min-h-screen flex-col bg-ground text-ink">
      <HeaderBar
        status={status}
        deviceName={deviceName}
        isBusy={isBusy}
        isSyncing={isSyncing}
        onConnect={() => void connect()}
        onDisconnect={() => void disconnect()}
        onSync={() => void sync()}
        onOpenHelp={() => setShowSetupHelp(true)}
      />

      <main
        id="main-content"
        className="mx-auto flex w-full max-w-[1360px] flex-1 flex-col gap-5 px-[var(--dp-margin)] py-6 sm:py-8"
      >
        {error && (
          <div
            role="alert"
            className="dp-panel flex flex-col gap-3 border-warn border-l-2 border-l-warn px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="flex items-start gap-3">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-warn" aria-hidden="true" />
              <p className="text-sm leading-relaxed text-warn-ink">{error.message}</p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              {(error.code === 'windows_driver_required' || error.code === 'connect_timeout') && (
                <button
                  type="button"
                  onClick={() => setShowSetupHelp(true)}
                  className="dp-btn dp-btn-secondary"
                >
                  Open Setup Guide
                </button>
              )}
              <button
                type="button"
                onClick={clearError}
                aria-label="Dismiss error"
                className="dp-btn dp-btn-secondary min-w-[44px] px-2.5"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        )}

        {status === 'connected' && state ? (
          <div className="dp-enter grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-stretch">
            <div className="lg:col-span-7">
              <VolumeControl volume={state.volume} disabled={isBusy} onChange={setVolume} />
            </div>
            <div className="lg:col-span-5">
              <QuickSwitchesPanel
                gain={state.gain}
                led={state.led}
                disabled={isBusy}
                onGainChange={(gain) => void setGain(gain)}
                onLedChange={(led) => void setLed(led)}
              />
            </div>
            <div className="lg:col-span-7">
              <FilterPanel
                filter={state.filter}
                disabled={isBusy}
                onFilterChange={(filter) => void setFilter(filter)}
              />
            </div>
            <div className="lg:col-span-5">{renderPresetsPanel()}</div>
          </div>
        ) : (
          <div className="dp-enter grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
            <div className="lg:col-span-7">
              {status === 'unsupported' ? (
                <section
                  aria-label="Browser compatibility notice"
                  className="dp-panel border-danger p-6 sm:p-8"
                >
                  <div className="flex items-start gap-3.5">
                    <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-danger" aria-hidden="true" />
                    <div className="space-y-2">
                      <h2 className="text-xl font-medium tracking-[-0.025em] text-ink">
                        WebUSB not supported in this browser
                      </h2>
                      <p className="text-[15px] leading-relaxed text-ink-secondary">
                        DawnPro Web communicates directly with your Moondrop Dawn Pro via hardware
                        USB control transfers, which are not available in this browser.
                      </p>
                      <p className="text-sm leading-relaxed text-muted">
                        Please open DawnPro Web in Google Chrome, Microsoft Edge, or Brave. You can
                        still manage or export your local presets beside this notice.
                      </p>
                    </div>
                  </div>
                </section>
              ) : (
                <section aria-label="Device connection" className="dp-panel p-6 sm:p-8">
                  <div className="flex flex-col gap-6 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0 flex-1">
                      <h2 className="text-2xl font-medium tracking-[-0.03em] text-ink sm:text-[30px]">
                        {status === 'connecting'
                          ? 'Connecting to Dawn Pro…'
                          : 'Connect your Moondrop Dawn Pro'}
                      </h2>
                      <p className="mt-3 max-w-2xl text-[15px] leading-relaxed text-ink-secondary">
                        Plug in your Dawn Pro DAC/AMP and authorize USB access to read and adjust
                        hardware volume, gain stage, digital filter, and LED indicator directly in
                        the browser.
                      </p>
                      <p className="mt-3 font-mono text-[13px] text-muted">
                        VID 2FC6 · PID F06A · Dual CS43131 · USB control EP0
                      </p>
                    </div>

                    <div className="dp-orbit-wrap" aria-hidden="true">
                      <div className="dp-orbit-ring" />
                      <div className="dp-orbit-disc" />
                      <div className="dp-orbit-track">
                        <span className="dp-orbit-star" />
                      </div>
                    </div>
                  </div>

                  <div className="mt-6 flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={() => void connect()}
                      disabled={isBusy || status === 'connecting'}
                      className="dp-btn dp-btn-primary px-5"
                    >
                      <span>{status === 'connecting' ? 'Authorizing USB…' : 'Select USB Device'}</span>
                      <ArrowRight className="dp-arrow h-4 w-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowSetupHelp(true)}
                      className="dp-btn dp-btn-secondary"
                    >
                      <HelpCircle className="h-4 w-4 text-muted" aria-hidden="true" />
                      Driver Setup Guide
                    </button>
                  </div>
                </section>
              )}
            </div>

            <div className="lg:col-span-5">{renderPresetsPanel()}</div>
          </div>
        )}
      </main>

      <footer className="border-t border-line bg-ground">
        <div className="mx-auto flex w-full max-w-[1360px] flex-wrap items-center justify-between gap-4 px-[var(--dp-margin)] py-6 text-[13px] text-muted">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span>DawnPro Web · Direct CS43131 hardware controller</span>
            <span className="font-mono">Settings persist on device</span>
          </div>

          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <button
              type="button"
              onClick={() => {
                toggleMotion();
              }}
              disabled={reducedByDevice}
              aria-pressed={!reducedByDevice && !motionEnabled}
              className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 text-muted transition-colors duration-150 hover:text-ink disabled:cursor-not-allowed disabled:opacity-60"
            >
              <span className="text-lg leading-none text-accent" aria-hidden="true">
                ◌
              </span>
              <span>
                {reducedByDevice
                  ? 'Motion off (device)'
                  : motionEnabled
                    ? 'Pause animations'
                    : 'Resume animations'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setShowDisclaimer(true)}
              className="dp-nav-link text-[13px]"
            >
              Disclaimer
            </button>

            <a
              href={SOURCE_REPO_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="dp-nav-link text-[13px]"
            >
              GitHub
            </a>

            <a
              href="https://nayu.moe/#works"
              target="_blank"
              rel="noopener noreferrer"
              className="dp-nav-link text-[13px]"
            >
              <span>Back to Works</span>
              <ArrowUpRight className="dp-arrow-diag h-3.5 w-3.5 text-accent" aria-hidden="true" />
            </a>
          </div>
        </div>
      </footer>

      <SetupHelpModal
        open={showSetupHelp}
        onClose={() => setShowSetupHelp(false)}
        errorCode={error?.code ?? null}
      />

      <DisclaimerModal
        open={showDisclaimer}
        canDismissWithoutAccept={disclaimerAcknowledged}
        onAccept={handleAcceptDisclaimer}
        onClose={() => setShowDisclaimer(false)}
      />
    </div>
  );
}
