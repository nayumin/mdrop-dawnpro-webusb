import { AlertCircle, HelpCircle, Usb, X } from 'lucide-react';
import { ControlPanel } from './components/ControlPanel';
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
}

export default function App(props: AppProps) {
  const dawnPro = useDawnPro(
    'usbOverride' in props
      ? {
          usb: props.usbOverride,
          createTransport: props.createTransport,
          delayMs: props.delayMs,
        }
      : {
          createTransport: props.createTransport,
          delayMs: props.delayMs,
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

  return (
    <div className="min-h-screen bg-[#0b0d12] text-[#e6eaf2]">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-5 px-4 py-5 sm:px-6 sm:py-8">
        <HeaderBar
          status={status}
          deviceName={deviceName}
          isBusy={isBusy}
          onConnect={() => void connect()}
          onDisconnect={() => void disconnect()}
          onSync={() => void sync()}
          onOpenHelp={() => setShowSetupHelp(true)}
        />

        <main className="flex flex-col gap-5">
          {status === 'unsupported' && (
            <section
              aria-label="Browser compatibility notice"
              className="rounded-2xl border border-rose-500/30 bg-[#131720] p-5 shadow-[0_12px_40px_rgba(0,0,0,0.45)] sm:p-6"
            >
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-300">
                  <AlertCircle className="h-5 w-5" aria-hidden="true" />
                </div>
                <div className="space-y-1.5">
                  <h2 className="text-base font-semibold text-white">WebUSB Not Supported in This Browser</h2>
                  <p className="text-sm text-slate-300">
                    DawnPro Web communicates directly with your Moondrop Dawn Pro via hardware USB
                    control transfers, which are not available in this browser.
                  </p>
                  <p className="text-xs text-slate-400">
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
              className="flex flex-col gap-3 rounded-2xl border border-amber-500/35 bg-amber-500/10 px-4 py-3.5 text-sm text-amber-100 sm:flex-row sm:items-center sm:justify-between sm:px-5"
            >
              <div className="flex items-start gap-2.5">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
                <p className="text-xs leading-relaxed sm:text-sm">{error.message}</p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {error.code === 'windows_driver_required' && (
                  <button
                    type="button"
                    onClick={() => setShowSetupHelp(true)}
                    className="rounded-lg border border-amber-400/40 bg-amber-500/20 px-3 py-1.5 text-xs font-semibold text-amber-100 transition hover:bg-amber-500/30"
                  >
                    Open Setup Guide
                  </button>
                )}
                <button
                  type="button"
                  onClick={clearError}
                  aria-label="Dismiss error"
                  className="rounded-lg border border-white/10 bg-black/20 p-1.5 text-amber-200 transition hover:bg-black/40"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}

          {(status === 'disconnected' || status === 'connecting') && (
            <section
              aria-label="Device connection"
              className="rounded-2xl border border-white/10 bg-[#131720] p-6 text-center shadow-[0_12px_40px_rgba(0,0,0,0.45)] sm:p-10"
            >
              <div className="mx-auto flex max-w-lg flex-col items-center">
                <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-cyan-400/25 bg-cyan-500/10 text-cyan-300 shadow-[0_0_24px_rgba(34,211,238,0.12)]">
                  <Usb className="h-6 w-6" aria-hidden="true" />
                </div>
                <h2 className="mt-4 text-lg font-semibold tracking-tight text-white">
                  {status === 'connecting' ? 'Connecting to Dawn Pro…' : 'Connect Your Moondrop Dawn Pro'}
                </h2>
                <p className="mt-2 text-sm text-slate-400">
                  Plug in your Dawn Pro DAC/AMP (<span className="font-mono text-slate-300">2FC6:F06A</span>)
                  and authorize USB access to read and adjust hardware volume, gain, DAC filter, and LED mode.
                </p>

                <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => void connect()}
                    disabled={isBusy || status === 'connecting'}
                    className="inline-flex items-center gap-2 rounded-xl border border-cyan-400/40 bg-cyan-500/20 px-5 py-2.5 text-sm font-semibold text-cyan-100 shadow-[0_0_24px_rgba(34,211,238,0.16)] transition hover:border-cyan-300/60 hover:bg-cyan-500/30 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <Usb className="h-4 w-4" aria-hidden="true" />
                    {status === 'connecting' ? 'Authorizing USB…' : 'Select USB Device'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowSetupHelp(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#0d1017] px-4 py-2.5 text-sm font-medium text-slate-300 transition hover:border-white/20 hover:text-white"
                  >
                    <HelpCircle className="h-4 w-4 text-slate-400" aria-hidden="true" />
                    Driver Setup Guide
                  </button>
                </div>
              </div>
            </section>
          )}

          {status === 'connected' && state && (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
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

        <footer className="pb-2 text-center text-xs text-slate-500">
          DawnPro Web · Direct CS43131 Hardware Controller · Settings persist on device
        </footer>
      </div>

      <SetupHelpModal
        open={showSetupHelp}
        onClose={() => setShowSetupHelp(false)}
        errorCode={error?.code ?? null}
      />
    </div>
  );
}
