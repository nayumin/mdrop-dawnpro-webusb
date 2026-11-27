import { useState } from 'react';
import { AlertCircle, HelpCircle, Usb, X } from 'lucide-react';
import { ControlPanel } from './components/ControlPanel';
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

  return (
    <div className="flex min-h-screen flex-col bg-ground text-ink">
      <HeaderBar
        status={status}
        deviceName={deviceName}
        isBusy={isBusy}
        onConnect={() => void connect()}
        onDisconnect={() => void disconnect()}
        onSync={() => void sync()}
        onOpenHelp={() => setShowSetupHelp(true)}
      />

      <main
        id="main-content"
        className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-4 py-7 sm:px-6 sm:py-10"
      >
        {status === 'unsupported' && (
          <section
            aria-label="Browser compatibility notice"
            className="dp-card border-danger/35 p-6"
          >
            <div className="flex items-start gap-3.5">
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-danger" aria-hidden="true" />
              <div className="space-y-1.5">
                <h2 className="text-base font-medium tracking-[-0.02em] text-ink">
                  WebUSB not supported in this browser
                </h2>
                <p className="text-[15px] leading-relaxed text-ink-secondary">
                  DawnPro Web communicates directly with your Moondrop Dawn Pro via hardware USB
                  control transfers, which are not available in this browser.
                </p>
                <p className="text-sm leading-relaxed text-muted">
                  Please open DawnPro Web in Google Chrome, Microsoft Edge, or Brave. You can still
                  manage or export your local presets below.
                </p>
              </div>
            </div>
          </section>
        )}

        {error && (
          <div
            role="alert"
            className="flex flex-col gap-3 rounded-2xl border border-warn/35 bg-surface px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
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

        {(status === 'disconnected' || status === 'connecting') && (
          <section aria-label="Device connection" className="dp-card dp-enter p-6 sm:p-8">
            <h2 className="text-2xl font-medium tracking-[-0.03em] text-ink sm:text-[28px]">
              {status === 'connecting' ? 'Connecting to Dawn Pro…' : 'Connect your Moondrop Dawn Pro'}
            </h2>
            <p className="mt-2.5 max-w-2xl text-[15px] leading-relaxed text-ink-secondary">
              Plug in your Dawn Pro DAC/AMP and authorize USB access to read and adjust hardware
              volume, gain stage, digital filter, and LED indicator directly in the browser.
            </p>
            <p className="mt-2 font-mono text-[13px] text-muted">
              VID 2FC6 · PID F06A · Dual CS43131 · USB control EP0
            </p>

            <div className="mt-6 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => void connect()}
                disabled={isBusy || status === 'connecting'}
                className="dp-btn dp-btn-primary px-5"
              >
                <Usb className="h-4 w-4" aria-hidden="true" />
                {status === 'connecting' ? 'Authorizing USB…' : 'Select USB Device'}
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

        {status === 'connected' && state && (
          <div className="dp-enter grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="lg:col-span-5">
              <VolumeControl volume={state.volume} disabled={isBusy} onChange={setVolume} />
            </div>
            <div className="lg:col-span-7">
              <ControlPanel
                state={state}
                disabled={isBusy}
                onGainChange={(gain) => void setGain(gain)}
                onFilterChange={(filter) => void setFilter(filter)}
                onLedChange={(led) => void setLed(led)}
              />
            </div>
          </div>
        )}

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
      </main>

      <footer className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-3 border-t border-line px-4 py-6 text-[13px] text-muted sm:px-6">
        <span>DawnPro Web · Direct CS43131 hardware controller</span>
        <div className="flex flex-wrap items-center gap-4">
          <span className="font-mono">Settings persist on device</span>
          <button
            type="button"
            onClick={() => setShowDisclaimer(true)}
            className="cursor-pointer py-1.5 text-ink-secondary underline decoration-line-strong underline-offset-4 transition-colors duration-150 hover:text-ink hover:decoration-action"
          >
            Disclaimer
          </button>
          <a
            href={SOURCE_REPO_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="py-1.5 text-ink-secondary underline decoration-line-strong underline-offset-4 transition-colors duration-150 hover:text-ink hover:decoration-action"
          >
            GitHub
          </a>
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
