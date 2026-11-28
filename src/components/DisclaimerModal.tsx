import { useRef } from 'react';
import { AlertTriangle, ExternalLink } from 'lucide-react';
import { useDialogFocus } from '../hooks/useDialogFocus';

export const DISCLAIMER_STORAGE_KEY = 'dawnpro-web.disclaimer-ack.v1';
export const SOURCE_REPO_URL = 'https://github.com/nayumin/mdrop-dawnpro-webusb';

export interface DisclaimerModalProps {
  open: boolean;
  canDismissWithoutAccept?: boolean;
  onAccept: () => void;
  onClose?: () => void;
}

export function hasAcknowledgedDisclaimer(): boolean {
  if (typeof window === 'undefined') {
    return false;
  }
  try {
    return window.localStorage.getItem(DISCLAIMER_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function persistDisclaimerAcknowledgment(): void {
  if (typeof window === 'undefined') {
    return;
  }
  try {
    window.localStorage.setItem(DISCLAIMER_STORAGE_KEY, '1');
  } catch {
    // Restricted storage or QuotaExceededError must not trap the user.
  }
}

export function DisclaimerModal({
  open,
  canDismissWithoutAccept = false,
  onAccept,
  onClose,
}: DisclaimerModalProps) {
  const dialogRef = useRef<HTMLDivElement>(null);

  useDialogFocus({
    open,
    dialogRef,
    onEscape: canDismissWithoutAccept ? onClose : undefined,
  });

  if (!open) {
    return null;
  }

  return (
    <div
      className="dp-modal-backdrop fixed inset-0 z-50 flex items-center justify-center p-4"
      onClick={(event) => {
        if (event.target === event.currentTarget && canDismissWithoutAccept && onClose) {
          onClose();
        }
      }}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="disclaimer-title"
        aria-describedby="disclaimer-body"
        className="dp-dialog-enter dp-scroll max-h-[calc(100svh-32px)] w-full max-w-lg overflow-y-auto border border-line bg-ground p-6 text-ink-secondary focus:outline-none sm:p-8"
      >
        <div className="flex items-start gap-3 border-b border-line pb-4">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-warn" aria-hidden="true" />
          <div>
            <h2
              id="disclaimer-title"
              className="text-lg font-medium tracking-[-0.02em] text-ink"
            >
              Read the source code before using
            </h2>
            <p className="mt-0.5 text-[13px] text-muted">
              Review before connecting USB hardware or running driver scripts
            </p>
          </div>
        </div>

        <div id="disclaimer-body" className="mt-5 space-y-4 text-sm leading-relaxed text-ink-secondary">
          <p>
            DawnPro Web sends direct WebUSB control transfers to your Moondrop Dawn Pro DAC/AMP and
            provides a Windows <code className="font-mono text-ink">MI_02</code> WinUSB helper
            script. Before using it, please read and understand how the code works in the public
            repository:
          </p>

          <a
            href={SOURCE_REPO_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="flex min-h-[44px] items-center justify-between gap-3 border border-line-strong bg-surface px-4 py-3 font-mono text-[13px] text-action-soft transition-colors duration-150 hover:border-accent hover:text-ink"
          >
            <span className="min-w-0 break-all">{SOURCE_REPO_URL}</span>
            <ExternalLink className="dp-arrow-diag h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
          </a>

          <div className="border border-warn bg-surface px-4 py-3 text-[13px] leading-relaxed text-warn-ink">
            <strong className="font-semibold text-ink">Use at your own risk.</strong> This project
            is provided as-is with no warranty. The author is not responsible for any hardware,
            driver, system, or data issues related to using this site or its scripts.
          </div>
        </div>

        <div className="mt-6 flex flex-col-reverse gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <a
            href={SOURCE_REPO_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="dp-btn dp-btn-secondary"
          >
            <ExternalLink className="dp-arrow-diag h-4 w-4 text-muted" aria-hidden="true" />
            View Source on GitHub
          </a>
          <button
            type="button"
            onClick={onAccept}
            className="dp-btn dp-btn-primary px-5"
          >
            I understand, continue
          </button>
        </div>
      </div>
    </div>
  );
}
