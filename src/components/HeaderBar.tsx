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
  { label: string; dotClass: string; textClass: string }
> = {
  connected: {
    label: 'Connected',
    dotClass: 'bg-[#76b39d]',
    textClass: 'text-[#9bd0bc]',
  },
  connecting: {
    label: 'Connecting',
    dotClass: 'bg-[#d4a359] animate-pulse',
    textClass: 'text-[#e8c388]',
  },
  disconnected: {
    label: 'Disconnected',
    dotClass: 'bg-[#6b6b6b]',
    textClass: 'text-[#949494]',
  },
  unsupported: {
    label: 'Unsupported',
    dotClass: 'bg-[#d47a7a]',
    textClass: 'text-[#ebb0b0]',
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
    <header className="border-b border-white/10 bg-[#111111]">
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-4 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <a href="#main-content" className="dp-skip-link">
          Skip to content
        </a>

        <div className="flex items-center gap-3.5">
          <svg
            viewBox="0 0 24 24"
            className="h-7 w-7 shrink-0"
            fill="none"
            aria-hidden="true"
          >
            <circle cx="12" cy="12" r="9.5" stroke="#a08672" strokeWidth="1.5" />
            <circle cx="12" cy="12" r="4.5" stroke="rgba(242, 242, 242, 0.32)" strokeWidth="1.25" />
            <circle cx="12" cy="12" r="1.75" fill="#f2f2f2" />
          </svg>

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-lg font-medium tracking-[-0.03em] text-[#f2f2f2]">
                DawnPro Web
              </h1>
              <span
                className={`inline-flex items-center gap-1.5 text-[13px] font-medium ${statusMeta.textClass}`}
              >
                <span className={`h-2 w-2 rounded-full ${statusMeta.dotClass}`} aria-hidden="true" />
                {statusMeta.label}
              </span>
            </div>
            <p className="mt-0.5 truncate font-mono text-[13px] text-[#949494]">
              {deviceName || 'MOONDROP Dawn Pro'} · CS43131 Dual DAC
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {status === 'connected' ? (
            <>
              <button
                type="button"
                onClick={onSync}
                disabled={isBusy}
                className="dp-btn dp-btn-secondary min-h-[44px]"
              >
                <RefreshCw className={`h-4 w-4 ${isBusy ? 'animate-spin' : ''}`} aria-hidden="true" />
                Sync
              </button>
              <button
                type="button"
                onClick={onDisconnect}
                disabled={isBusy}
                className="dp-btn dp-btn-danger min-h-[44px]"
              >
                <Unplug className="h-4 w-4" aria-hidden="true" />
                Disconnect
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={onConnect}
              disabled={isBusy || status === 'connecting' || status === 'unsupported'}
              className="dp-btn dp-btn-primary min-h-[44px]"
            >
              <Usb className="h-4 w-4" aria-hidden="true" />
              {status === 'connecting' ? 'Connecting…' : 'Connect Dawn Pro'}
            </button>
          )}

          <button
            type="button"
            onClick={onOpenHelp}
            className="dp-btn dp-btn-secondary min-h-[44px]"
          >
            <HelpCircle className="h-4 w-4 text-[#949494]" aria-hidden="true" />
            Setup Help
          </button>
        </div>
      </div>
    </header>
  );
}
