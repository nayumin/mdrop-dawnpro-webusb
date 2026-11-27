import { HelpCircle, RefreshCw, Unplug, Usb } from 'lucide-react';
import type { ConnectionStatus } from '../hooks/useDawnPro';

export interface HeaderBarProps {
  status: ConnectionStatus;
  deviceName: string;
  isBusy: boolean;
  onConnect: () => void;
  onDisconnect: () => void;
  onSync: () => void;
  onOpenHelp: () => void;
}

const STATUS_META: Record<
  ConnectionStatus,
  { label: string; dotClass: string; pillClass: string }
> = {
  connected: {
    label: 'Connected',
    dotClass: 'bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.85)]',
    pillClass: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300',
  },
  connecting: {
    label: 'Connecting',
    dotClass: 'bg-amber-400 animate-pulse shadow-[0_0_8px_rgba(251,191,36,0.7)]',
    pillClass: 'border-amber-500/30 bg-amber-500/10 text-amber-300',
  },
  disconnected: {
    label: 'Disconnected',
    dotClass: 'bg-slate-500',
    pillClass: 'border-white/10 bg-white/[0.03] text-slate-300',
  },
  unsupported: {
    label: 'Unsupported',
    dotClass: 'bg-rose-400 shadow-[0_0_8px_rgba(251,113,133,0.65)]',
    pillClass: 'border-rose-500/30 bg-rose-500/10 text-rose-300',
  },
};

export function HeaderBar({
  status,
  deviceName,
  isBusy,
  onConnect,
  onDisconnect,
  onSync,
  onOpenHelp,
}: HeaderBarProps) {
  const statusMeta = STATUS_META[status];

  return (
    <header className="rounded-2xl border border-white/10 bg-[#131720] px-4 py-3.5 shadow-[0_12px_40px_rgba(0,0,0,0.45)] sm:px-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-gradient-to-br from-[#1d2331] to-[#0e1118] shadow-inner">
            <span className="font-mono text-xs font-bold tracking-wider text-cyan-300">DP</span>
          </div>
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="text-base font-semibold tracking-tight text-[#e6eaf2] sm:text-lg">
                DawnPro Web
              </h1>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${statusMeta.pillClass}`}
              >
                <span className={`h-2 w-2 rounded-full ${statusMeta.dotClass}`} aria-hidden="true" />
                {statusMeta.label}
              </span>
            </div>
            <p className="mt-0.5 font-mono text-xs text-slate-400">
              {deviceName || 'MOONDROP Dawn Pro'} · CS43131 Dual DAC
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {status === 'connected' ? (
            <>
              <button
                type="button"
                onClick={onSync}
                disabled={isBusy}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#1a202c] px-3 py-2 text-xs font-medium text-slate-200 transition hover:border-white/20 hover:bg-[#222938] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${isBusy ? 'animate-spin' : ''}`} />
                Sync
              </button>
              <button
                type="button"
                onClick={onDisconnect}
                disabled={isBusy}
                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/25 bg-rose-500/10 px-3 py-2 text-xs font-medium text-rose-200 transition hover:border-rose-400/40 hover:bg-rose-500/20 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Unplug className="h-3.5 w-3.5" />
                Disconnect
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={onConnect}
              disabled={isBusy || status === 'connecting' || status === 'unsupported'}
              className="inline-flex items-center gap-2 rounded-xl border border-cyan-400/35 bg-cyan-500/15 px-4 py-2 text-xs font-semibold text-cyan-100 shadow-[0_0_20px_rgba(34,211,238,0.12)] transition hover:border-cyan-300/60 hover:bg-cyan-500/25 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Usb className="h-3.5 w-3.5" />
              {status === 'connecting' ? 'Connecting…' : 'Connect Dawn Pro'}
            </button>
          )}

          <button
            type="button"
            onClick={onOpenHelp}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#0e1219] px-3 py-2 text-xs font-medium text-slate-300 transition hover:border-white/20 hover:text-white"
          >
            <HelpCircle className="h-3.5 w-3.5 text-slate-400" />
            Setup Help
          </button>
        </div>
      </div>
    </header>
  );
}
