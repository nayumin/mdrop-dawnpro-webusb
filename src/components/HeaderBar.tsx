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
    dotClass: 'bg-ok',
    textClass: 'text-ok-ink',
  },
  connecting: {
    label: 'Connecting',
    dotClass: 'bg-warn motion-safe:animate-pulse',
    textClass: 'text-warn-ink',
  },
  disconnected: {
    label: 'Disconnected',
    dotClass: 'bg-muted-dim',
    textClass: 'text-muted',
  },
  unsupported: {
    label: 'Unsupported',
    dotClass: 'bg-danger',
    textClass: 'text-danger-ink',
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
    <header className="border-b border-line bg-ground">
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
            <circle cx="12" cy="12" r="9.5" stroke="var(--color-action)" strokeWidth="1.5" />
            <circle cx="12" cy="12" r="4.5" stroke="var(--color-line-strong)" strokeWidth="1.25" />
            <circle cx="12" cy="12" r="1.75" fill="var(--color-ink)" />
          </svg>

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-lg font-medium tracking-[-0.03em] text-ink">
                DawnPro Web
              </h1>
              <span
                className={`inline-flex items-center gap-1.5 text-[13px] font-medium ${statusMeta.textClass}`}
              >
                <span className={`h-2 w-2 rounded-full ${statusMeta.dotClass}`} aria-hidden="true" />
                {statusMeta.label}
              </span>
            </div>
            <p className="mt-0.5 truncate font-mono text-[13px] text-muted">
              {deviceName || 'MOONDROP Dawn Pro'} · CS43131 Dual DAC
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
          {status === 'connected' ? (
            <>
              <button
                type="button"
                onClick={onSync}
                disabled={isBusy}
                className="dp-btn dp-btn-secondary px-3 sm:px-4"
              >
                <RefreshCw
                  className={`h-4 w-4 ${isBusy ? 'motion-safe:animate-spin' : ''}`}
                  aria-hidden="true"
                />
                Sync
              </button>
              <button
                type="button"
                onClick={onDisconnect}
                disabled={isBusy}
                className="dp-btn dp-btn-danger px-3 sm:px-4"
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
              className="dp-btn dp-btn-primary"
            >
              <Usb className="h-4 w-4" aria-hidden="true" />
              {status === 'connecting' ? 'Connecting…' : 'Connect Dawn Pro'}
            </button>
          )}

          <button
            type="button"
            onClick={onOpenHelp}
            className="dp-btn dp-btn-secondary px-3 sm:px-4"
          >
            <HelpCircle className="h-4 w-4 text-muted" aria-hidden="true" />
            Setup Help
          </button>
        </div>
      </div>
    </header>
  );
}
