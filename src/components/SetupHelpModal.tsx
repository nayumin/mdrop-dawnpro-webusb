/// <reference types="vite/client" />
import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { AlertTriangle, Check, Copy, Terminal, Usb, X } from 'lucide-react';
import { useDialogFocus } from '../hooks/useDialogFocus';
import type { DawnProErrorCode } from '../protocol/errors';

export interface SetupHelpModalProps {
  open: boolean;
  onClose: () => void;
  errorCode?: DawnProErrorCode | null;
}

type SetupTab = 'windows' | 'linux';

const UDEV_RULE = 'SUBSYSTEM=="usb", ATTRS{idVendor}=="2fc6", MODE="0666"';
const UDEV_RELOAD_CMD = 'sudo udevadm control --reload-rules && sudo udevadm trigger';
const SETUP_SCRIPT_URL =
  (import.meta.env.VITE_SETUP_SCRIPT_URL as string | undefined)?.trim() ||
  'https://mdrop.nayu.moe/setup.ps1';
const WINDOWS_SETUP_CMD = `irm ${SETUP_SCRIPT_URL} | iex`;
const WINDOWS_REVERT_CMD = `& ([scriptblock]::Create((irm ${SETUP_SCRIPT_URL}))) -Revert`;

function detectDefaultTab(): SetupTab {
  if (typeof navigator === 'undefined') {
    return 'windows';
  }
  const ua = navigator.userAgent ?? '';
  if (/linux/i.test(ua) && !/android/i.test(ua)) {
    return 'linux';
  }
  return 'windows';
}

export function SetupHelpModal({ open, onClose, errorCode }: SetupHelpModalProps) {
  const [activeTab, setActiveTab] = useState<SetupTab>(() => detectDefaultTab());
  const [copiedId, setCopiedId] = useState<'rule' | 'cmd' | 'setup' | 'revert' | null>(null);
  const copyTimerRef = useRef<number | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const windowsTabRef = useRef<HTMLButtonElement>(null);
  const linuxTabRef = useRef<HTMLButtonElement>(null);
  const isMountedRef = useRef(true);
  const openRef = useRef(open);
  openRef.current = open;

  const clearCopyTimer = useCallback(() => {
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      clearCopyTimer();
    };
  }, [clearCopyTimer]);

  useEffect(() => {
    if (!open) {
      clearCopyTimer();
      setCopiedId(null);
      return;
    }
    if (errorCode === 'windows_driver_required') {
      setActiveTab('windows');
    }
  }, [open, errorCode, clearCopyTimer]);

  useDialogFocus({
    open,
    dialogRef,
    onEscape: onClose,
  });

  if (!open) {
    return null;
  }

  const copyText = async (text: string, id: 'rule' | 'cmd' | 'setup' | 'revert') => {
    if (typeof navigator === 'undefined' || !navigator.clipboard?.writeText) {
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
      if (!isMountedRef.current || !openRef.current) {
        return;
      }
      clearCopyTimer();
      setCopiedId(id);
      copyTimerRef.current = window.setTimeout(() => {
        copyTimerRef.current = null;
        if (isMountedRef.current) {
          setCopiedId((current) => (current === id ? null : current));
        }
      }, 2000);
    } catch {
      // Clipboard API may be unavailable in restricted contexts.
    }
  };

  const handleTabKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    let nextTab: SetupTab | null = null;
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      nextTab = activeTab === 'windows' ? 'linux' : 'windows';
    } else if (event.key === 'Home') {
      nextTab = 'windows';
    } else if (event.key === 'End') {
      nextTab = 'linux';
    }

    if (nextTab) {
      event.preventDefault();
      setActiveTab(nextTab);
      const targetBtn = nextTab === 'windows' ? windowsTabRef.current : linuxTabRef.current;
      targetBtn?.focus();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="setup-help-title"
        className="dp-enter dp-scroll max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-line-strong bg-surface p-5 text-ink-secondary focus:outline-none sm:p-6"
      >
        <div className="flex items-start justify-between gap-4 border-b border-line pb-4">
          <div className="flex items-center gap-3">
            <Usb className="h-5 w-5 shrink-0 text-action" aria-hidden="true" />
            <div>
              <h2 id="setup-help-title" className="text-base font-medium tracking-[-0.01em] text-ink">
                WebUSB driver & permissions guide
              </h2>
              <p className="mt-0.5 font-mono text-[13px] text-muted">
                Moondrop Dawn Pro · VID 0x2FC6 · PID 0xF06A
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close setup guide"
            className="dp-btn dp-btn-secondary min-w-[44px] px-2.5"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {errorCode === 'windows_driver_required' && (
          <div className="mt-4 rounded-lg border border-warn/40 bg-warn/10 px-4 py-3 text-[13px] leading-relaxed text-warn-ink">
            Windows blocked WebUSB access because Interface 2 (<code className="font-mono">MI_02</code>) is
            still bound to <code className="font-mono">HidUsb</code>. Follow the steps below for{' '}
            <code className="font-mono">MI_02</code> only.
          </div>
        )}

        {/* Platform Tabs */}
        <div
          role="tablist"
          aria-label="Operating system setup guides"
          onKeyDown={handleTabKeyDown}
          className="mt-4 grid grid-cols-2 gap-1.5 rounded-xl border border-line bg-ground p-1"
        >
          <button
            ref={windowsTabRef}
            id="setup-tab-windows"
            type="button"
            role="tab"
            aria-selected={activeTab === 'windows'}
            aria-controls="setup-panel-windows"
            tabIndex={activeTab === 'windows' ? 0 : -1}
            onClick={() => setActiveTab('windows')}
            className={`min-h-[44px] cursor-pointer whitespace-nowrap rounded-lg px-3 py-2 text-[13px] font-medium transition duration-150 ${
              activeTab === 'windows'
                ? 'bg-action font-semibold text-action-ink'
                : 'text-muted hover:text-ink'
            }`}
          >
            Windows (MI_02)
          </button>
          <button
            ref={linuxTabRef}
            id="setup-tab-linux"
            type="button"
            role="tab"
            aria-selected={activeTab === 'linux'}
            aria-controls="setup-panel-linux"
            tabIndex={activeTab === 'linux' ? 0 : -1}
            onClick={() => setActiveTab('linux')}
            className={`min-h-[44px] cursor-pointer whitespace-nowrap rounded-lg px-3 py-2 text-[13px] font-medium transition duration-150 ${
              activeTab === 'linux'
                ? 'bg-action font-semibold text-action-ink'
                : 'text-muted hover:text-ink'
            }`}
          >
            Linux (udev)
          </button>
        </div>

        {activeTab === 'windows' ? (
          <div
            id="setup-panel-windows"
            role="tabpanel"
            aria-labelledby="setup-tab-windows"
            className="mt-5 space-y-5 text-sm leading-relaxed"
          >
            <div className="rounded-lg border border-danger/35 bg-danger/10 p-4 text-[13px] text-danger-ink">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-danger" aria-hidden="true" />
                <div className="space-y-1">
                  <p className="font-semibold text-ink">
                    Warning: replace only Interface 2 (MI_02 / 2FC6 F06A 02)
                  </p>
                  <p>
                    <strong>Never</strong> replace <code className="font-mono">MI_00</code> (
                    <code className="font-mono">CTUAC2</code> audio interface) or the composite parent (
                    <code className="font-mono">usbccgp</code>), or Windows USB audio playback will stop
                    working.
                  </p>
                </div>
              </div>
            </div>

            <div className="space-y-3 border-t border-line pt-4 text-[13px] text-ink-secondary">
              <h3 className="text-sm font-medium text-ink">
                Option A: Automated PowerShell script (prebuilt libwdi, no Zadig)
              </h3>
              <p>
                Run in PowerShell — auto-elevates via UAC and downloads &amp; SHA-256-verifies{' '}
                <code className="font-mono text-ink">dawnpro-winusb.exe</code> (no Zadig or compiler
                required):
              </p>
              <div className="flex flex-col items-stretch gap-2.5 rounded-lg border border-line bg-ground p-3 sm:flex-row sm:items-center sm:justify-between">
                <code className="min-w-0 flex-1 break-words font-mono text-[13px] text-action-soft select-all">
                  {WINDOWS_SETUP_CMD}
                </code>
                <button
                  type="button"
                  onClick={() => void copyText(WINDOWS_SETUP_CMD, 'setup')}
                  className="dp-btn dp-btn-secondary shrink-0 px-3 text-[13px]"
                >
                  {copiedId === 'setup' ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-ok" aria-hidden="true" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      Copy setup command
                    </>
                  )}
                </button>
              </div>
              <p className="text-muted">
                Running from a GitHub clone locally? Use{' '}
                <code className="font-mono text-ink-secondary">.\tools\dawnpro-winusb\setup.ps1</code>{' '}
                (supports <code className="font-mono text-ink-secondary">-Check</code> and{' '}
                <code className="font-mono text-ink-secondary">-Revert</code>). Or open{' '}
                <strong className="text-ink-secondary">Option B (Zadig)</strong>: open{' '}
                <strong className="text-ink-secondary">Options → List All Devices</strong>, pick{' '}
                <strong className="text-ink-secondary">MOONDROP Dawn Pro (Interface 2)</strong> (USB ID{' '}
                <code className="rounded bg-ink/10 px-1.5 py-0.5 font-mono text-action-soft">
                  2FC6 F06A 02
                </code>
                , <code className="font-mono text-ink-secondary">HidUsb</code>), and replace with{' '}
                <code className="rounded bg-ink/10 px-1.5 py-0.5 font-mono text-ok-ink">WinUSB</code>.
              </p>
            </div>

            <div className="space-y-3 border-t border-line pt-4 text-[13px] text-ink-secondary">
              <h3 className="text-sm font-medium text-ink">Revert to stock Windows driver</h3>
              <p>
                Run in PowerShell — auto-elevates via UAC, removes the{' '}
                <code className="font-mono text-ink">MI_02</code> WinUSB driver package from the Driver
                Store, and restores stock <code className="font-mono text-ink">HidUsb</code>:
              </p>
              <div className="flex flex-col items-stretch gap-2.5 rounded-lg border border-line bg-ground p-3 sm:flex-row sm:items-center sm:justify-between">
                <code className="min-w-0 flex-1 break-words font-mono text-[13px] text-action-soft select-all">
                  {WINDOWS_REVERT_CMD}
                </code>
                <button
                  type="button"
                  onClick={() => void copyText(WINDOWS_REVERT_CMD, 'revert')}
                  className="dp-btn dp-btn-secondary shrink-0 px-3 text-[13px]"
                >
                  {copiedId === 'revert' ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-ok" aria-hidden="true" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      Copy revert command
                    </>
                  )}
                </button>
              </div>
              <p className="text-muted">
                Or in <strong className="text-ink-secondary">Device Manager</strong> →{' '}
                <strong className="text-ink-secondary">Universal Serial Bus devices</strong> → confirm{' '}
                <code className="font-mono text-ink-secondary">MI_02</code> under{' '}
                <em>Details → Hardware Ids</em> →{' '}
                <strong className="text-ink-secondary">Uninstall device</strong> → check{' '}
                <strong className="text-ink-secondary">
                  Attempt to remove the driver for this device
                </strong>{' '}
                (Windows 11) /{' '}
                <strong className="text-ink-secondary">
                  Delete the driver software for this device
                </strong>{' '}
                (Windows 10) → unplug and replug to restore{' '}
                <code className="font-mono text-ink-secondary">HidUsb</code> (otherwise Windows will
                rebind the cached <code className="font-mono text-ink-secondary">WinUSB</code> package).
              </p>
            </div>
          </div>
        ) : (
          <div
            id="setup-panel-linux"
            role="tabpanel"
            aria-labelledby="setup-tab-linux"
            className="mt-5 space-y-5 text-[13px] text-ink-secondary"
          >
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-sm font-medium text-ink">
                <Terminal className="h-4 w-4 text-action" aria-hidden="true" />
                <h3>udev rule for WebUSB access</h3>
              </div>
              <p>
                Create{' '}
                <code className="rounded bg-ink/10 px-1.5 py-0.5 font-mono text-action-soft">
                  /etc/udev/rules.d/99-dawn-pro.rules
                </code>{' '}
                with the following line so Chromium can access the Dawn Pro without root:
              </p>

              <div className="flex flex-col items-stretch gap-2.5 rounded-lg border border-line bg-ground p-3 sm:flex-row sm:items-center sm:justify-between">
                <code className="min-w-0 flex-1 break-words font-mono text-[13px] text-ok-ink select-all">
                  {UDEV_RULE}
                </code>
                <button
                  type="button"
                  onClick={() => void copyText(UDEV_RULE, 'rule')}
                  className="dp-btn dp-btn-secondary shrink-0 px-3 text-[13px]"
                >
                  {copiedId === 'rule' ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-ok" aria-hidden="true" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      Copy rule
                    </>
                  )}
                </button>
              </div>
            </div>

            <div className="space-y-3 border-t border-line pt-4">
              <h3 className="text-sm font-medium text-ink">Reload udev rules</h3>
              <p>Run the following command, then unplug and replug your Dawn Pro:</p>
              <div className="flex flex-col items-stretch gap-2.5 rounded-lg border border-line bg-ground p-3 sm:flex-row sm:items-center sm:justify-between">
                <code className="min-w-0 flex-1 break-words font-mono text-[13px] text-action-soft select-all">
                  {UDEV_RELOAD_CMD}
                </code>
                <button
                  type="button"
                  onClick={() => void copyText(UDEV_RELOAD_CMD, 'cmd')}
                  className="dp-btn dp-btn-secondary shrink-0 px-3 text-[13px]"
                >
                  {copiedId === 'cmd' ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-ok" aria-hidden="true" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      Copy command
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        )}

        <div className="mt-5 flex justify-end border-t border-line pt-4">
          <button
            type="button"
            onClick={onClose}
            className="dp-btn dp-btn-secondary"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
