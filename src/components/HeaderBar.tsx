import { ArrowRight, ArrowUpRight, HelpCircle, RefreshCw, Unplug } from 'lucide-react';
import type { ConnectionStatus } from '../hooks/useDawnPro';

export interface HeaderBarProps {
  status: ConnectionStatus;
  deviceName: string;
  isBusy: boolean;
  isSyncing?: boolean;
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
  isSyncing = false,
  onConnect,
  onDisconnect,
  onSync,
  onOpenHelp,
}: HeaderBarProps) {
  const statusMeta = STATUS_META[status];

  return (
    <header className="border-b border-line bg-ground">
      <div className="mx-auto flex w-full max-w-[1360px] flex-col gap-4 px-[var(--dp-margin)] py-4 lg:flex-row lg:items-center lg:justify-between">
        <a href="#main-content" className="dp-skip-link">
          Skip to content
        </a>

        <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2">
          <div className="inline-flex items-baseline gap-2 whitespace-nowrap tracking-[-0.035em]">
            <strong className="text-xl font-bold text-ink">nayumi</strong>
            <span className="text-base text-muted">/ dawnpro</span>
          </div>

          <span className="hidden h-4 w-px bg-line sm:inline-block" aria-hidden="true" />

          <h1 className="text-xl font-medium tracking-[-0.025em] text-ink">DawnPro Web</h1>

          <div
            className={`inline-flex items-center gap-2 border border-line bg-surface px-2.5 py-1 font-mono text-xs ${statusMeta.textClass}`}
          >
            <span className={`h-2 w-2 rounded-full ${statusMeta.dotClass}`} aria-hidden="true" />
            <span>{statusMeta.label}</span>
          </div>

          <p className="min-w-0 truncate font-mono text-xs text-muted">
            {deviceName || 'MOONDROP Dawn Pro'} · CS43131
          </p>
        </div>

        <nav
          aria-label="Primary actions"
          className="flex flex-wrap items-center gap-2.5 sm:gap-3"
        >
          <a
            href="https://nayu.moe/#works"
            target="_blank"
            rel="noopener noreferrer"
            className="dp-nav-link px-1 text-sm font-medium"
          >
            <span>Works</span>
            <ArrowUpRight className="dp-arrow-diag h-4 w-4 text-accent" aria-hidden="true" />
          </a>

          {status === 'connected' ? (
            <>
              <button
                type="button"
                onClick={onSync}
                disabled={isBusy || isSyncing}
                className="dp-btn dp-btn-secondary px-3 sm:px-4"
              >
                <RefreshCw
                  className={`h-4 w-4 ${isSyncing ? 'motion-safe:animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>Sync</span>
              </button>
              <button
                type="button"
                onClick={onDisconnect}
                disabled={isBusy}
                className="dp-btn dp-btn-danger px-3 sm:px-4"
              >
                <Unplug className="h-4 w-4" aria-hidden="true" />
                <span>Disconnect</span>
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={onConnect}
              disabled={isBusy || status === 'connecting' || status === 'unsupported'}
              className="dp-btn dp-btn-primary px-4"
            >
              <span>{status === 'connecting' ? 'Connecting…' : 'Connect Dawn Pro'}</span>
              <ArrowRight className="dp-arrow h-4 w-4" aria-hidden="true" />
            </button>
          )}

          <button
            type="button"
            onClick={onOpenHelp}
            className="dp-btn dp-btn-secondary px-3 sm:px-4"
          >
            <HelpCircle className="h-4 w-4 text-muted" aria-hidden="true" />
            <span>Setup Help</span>
          </button>
        </nav>
      </div>
    </header>
  );
}
