import { useEffect } from 'react';
import { AlertTriangle, ExternalLink } from 'lucide-react';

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
  useEffect(() => {
    if (!open || !canDismissWithoutAccept || !onClose) {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, canDismissWithoutAccept, onClose]);

  if (!open) {
    return null;
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      onClick={(event) => {
        if (event.target === event.currentTarget && canDismissWithoutAccept && onClose) {
          onClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="disclaimer-title"
        aria-describedby="disclaimer-body"
        className="dp-enter max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-white/12 bg-[#1c1c1c] p-6 text-[#d6d6d6]"
      >
        <div className="flex items-start gap-3 border-b border-white/10 pb-4">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[#d4a359]" aria-hidden="true" />
          <div>
            <h2
              id="disclaimer-title"
              className="text-lg font-medium tracking-[-0.02em] text-[#f2f2f2]"
            >
              Read the source code before using
            </h2>
            <p className="mt-0.5 text-[13px] text-[#949494]">
              Review before connecting USB hardware or running driver scripts
            </p>
          </div>
        </div>

        <div id="disclaimer-body" className="mt-4 space-y-4 text-sm leading-relaxed text-[#d6d6d6]">
          <p>
            DawnPro Web sends direct WebUSB control transfers to your Moondrop Dawn Pro DAC/AMP and
            provides a Windows <code className="font-mono text-[#f2f2f2]">MI_02</code> WinUSB helper
            script. Before using it, please read and understand how the code works in the public
            repository:
          </p>

          <a
            href={SOURCE_REPO_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="flex min-h-[44px] items-center justify-between gap-3 rounded-xl border border-white/12 bg-[#161616] px-4 py-3 font-mono text-[13px] text-[#e5d6c8] transition-colors duration-150 hover:border-[#a08672] hover:text-[#f2f2f2]"
          >
            <span className="min-w-0 break-all">{SOURCE_REPO_URL}</span>
            <ExternalLink className="h-4 w-4 shrink-0 text-[#a08672]" aria-hidden="true" />
          </a>

          <div className="rounded-xl border border-[#d4a359]/35 bg-[#d4a359]/10 px-4 py-3 text-[13px] leading-relaxed text-[#f2e2c4]">
            <strong className="font-semibold text-[#f7ebd1]">Use at your own risk.</strong> This
            project is provided as-is with no warranty. The author is not responsible for any
            hardware, driver, system, or data issues related to using this site or its scripts.
          </div>
        </div>

        <div className="mt-6 flex flex-col-reverse gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <a
            href={SOURCE_REPO_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="dp-btn dp-btn-secondary min-h-[44px]"
          >
            <ExternalLink className="h-4 w-4 text-[#949494]" aria-hidden="true" />
            View Source on GitHub
          </a>
          <button
            type="button"
            onClick={onAccept}
            className="dp-btn dp-btn-primary min-h-[44px] px-5"
          >
            I understand, continue
          </button>
        </div>
      </div>
    </div>
  );
}
