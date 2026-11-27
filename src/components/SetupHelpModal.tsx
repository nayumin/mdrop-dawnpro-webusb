/// <reference types="vite/client" />
import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, Check, Copy, Terminal, Usb, X } from 'lucide-react';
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
const WINDOWS_REVERT_CMD =
  "Get-PnpDevice -PresentOnly | Where-Object { $_.InstanceId -like 'USB\\VID_2FC6&PID_F06A&MI_02\\*' } | ForEach-Object { pnputil /remove-device $_.InstanceId }; pnputil /scan-devices";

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

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, errorCode, onClose, clearCopyTimer]);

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

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="setup-help-title"
        className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-white/12 bg-[#1c1c1c] p-5 text-[#d6d6d6] sm:p-6"
      >
        <div className="flex items-start justify-between gap-4 border-b border-white/10 pb-4">
          <div className="flex items-center gap-3">
            <Usb className="h-5 w-5 shrink-0 text-[#a08672]" aria-hidden="true" />
            <div>
              <h2 id="setup-help-title" className="text-base font-medium tracking-[-0.01em] text-[#f2f2f2]">
                WebUSB driver & permissions guide
              </h2>
              <p className="mt-0.5 font-mono text-[13px] text-[#949494]">
                Moondrop Dawn Pro · VID 0x2FC6 · PID 0xF06A
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close setup guide"
            className="dp-btn dp-btn-secondary min-h-[40px] px-2.5"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {errorCode === 'windows_driver_required' && (
          <div className="mt-4 rounded-xl border border-[#d4a359]/40 bg-[#d4a359]/10 px-4 py-3 text-[13px] leading-relaxed text-[#f2e2c4]">
            Windows blocked WebUSB access because Interface 2 (<code className="font-mono">MI_02</code>) is
            still bound to <code className="font-mono">HidUsb</code>. Follow the steps below for{' '}
            <code className="font-mono">MI_02</code> only.
          </div>
        )}

        {/* Platform Tabs */}
        <div
          role="tablist"
          aria-label="Operating system setup guides"
          className="mt-4 grid grid-cols-2 gap-1.5 rounded-xl border border-white/10 bg-[#111111] p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'windows'}
            onClick={() => setActiveTab('windows')}
            className={`min-h-[40px] cursor-pointer rounded-lg px-3 py-2 text-[13px] font-medium transition duration-150 ${
              activeTab === 'windows'
                ? 'bg-[#a08672] font-semibold text-[#111111]'
                : 'text-[#949494] hover:text-[#f2f2f2]'
            }`}
          >
            Windows (Zadig MI_02)
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'linux'}
            onClick={() => setActiveTab('linux')}
            className={`min-h-[40px] cursor-pointer rounded-lg px-3 py-2 text-[13px] font-medium transition duration-150 ${
              activeTab === 'linux'
                ? 'bg-[#a08672] font-semibold text-[#111111]'
                : 'text-[#949494] hover:text-[#f2f2f2]'
            }`}
          >
            Linux (udev rules)
          </button>
        </div>

        {activeTab === 'windows' ? (
          <div role="tabpanel" className="mt-4 space-y-4 text-sm leading-relaxed">
            <div className="rounded-xl border border-[#d47a7a]/40 bg-[#d47a7a]/10 p-4 text-[13px] text-[#f2d6d6]">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#d47a7a]" aria-hidden="true" />
                <div className="space-y-1">
                  <p className="font-semibold text-[#f7e1e1]">
                    Warning: replace only Interface 2 (MI_02 / 2FC6 F06A 02)
                  </p>
                  <p className="text-[#f2d6d6]">
                    <strong>Never</strong> replace <code className="font-mono">MI_00</code> (
                    <code className="font-mono">CTUAC2</code> audio interface) or the composite parent (
                    <code className="font-mono">usbccgp</code>), or Windows USB audio playback will stop
                    working.
                  </p>
                </div>
              </div>
            </div>

            <div className="space-y-3 rounded-xl border border-white/10 bg-[#161616] p-4 text-[13px] text-[#d6d6d6]">
              <h3 className="text-sm font-medium text-[#f2f2f2]">
                Option A: Automated PowerShell script (prebuilt libwdi, no Zadig)
              </h3>
              <p>
                Run in PowerShell — auto-elevates via UAC and downloads &amp; SHA-256-verifies{' '}
                <code className="font-mono text-[#f2f2f2]">dawnpro-winusb.exe</code> (no Zadig or compiler
                required):
              </p>
              <div className="flex items-center justify-between gap-2.5 rounded-lg border border-white/10 bg-[#111111] p-3">
                <code className="overflow-x-auto font-mono text-[13px] text-[#e5d6c8]">
                  {WINDOWS_SETUP_CMD}
                </code>
                <button
                  type="button"
                  onClick={() => void copyText(WINDOWS_SETUP_CMD, 'setup')}
                  className="dp-btn dp-btn-secondary min-h-[38px] shrink-0 px-3 py-1.5 text-[13px]"
                >
                  {copiedId === 'setup' ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-[#76b39d]" aria-hidden="true" />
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
              <p className="text-[#949494]">
                Running from a GitHub clone locally? Use{' '}
                <code className="font-mono text-[#d6d6d6]">.\tools\dawnpro-winusb\setup.ps1</code> (supports{' '}
                <code className="font-mono text-[#d6d6d6]">-Check</code> and{' '}
                <code className="font-mono text-[#d6d6d6]">-Revert</code>). Or open{' '}
                <strong className="text-[#d6d6d6]">Option B (Zadig)</strong>: open{' '}
                <strong className="text-[#d6d6d6]">Options → List All Devices</strong>, pick{' '}
                <strong className="text-[#d6d6d6]">MOONDROP Dawn Pro (Interface 2)</strong> (USB ID{' '}
                <code className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[#e5d6c8]">
                  2FC6 F06A 02
                </code>
                , <code className="font-mono text-[#d6d6d6]">HidUsb</code>), and replace with{' '}
                <code className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[#9bd0bc]">WinUSB</code>.
              </p>
            </div>

            <div className="space-y-3 rounded-xl border border-white/10 bg-[#161616] p-4 text-[13px] text-[#d6d6d6]">
              <h3 className="text-sm font-medium text-[#f2f2f2]">Revert to stock Windows driver</h3>
              <p>
                Run this one-liner in an <strong className="text-[#f2f2f2]">Administrator PowerShell</strong>{' '}
                (built-in Windows tools only):
              </p>
              <div className="flex items-center justify-between gap-2.5 rounded-lg border border-white/10 bg-[#111111] p-3">
                <code className="overflow-x-auto font-mono text-[13px] text-[#e5d6c8]">
                  {WINDOWS_REVERT_CMD}
                </code>
                <button
                  type="button"
                  onClick={() => void copyText(WINDOWS_REVERT_CMD, 'revert')}
                  className="dp-btn dp-btn-secondary min-h-[38px] shrink-0 px-3 py-1.5 text-[13px]"
                >
                  {copiedId === 'revert' ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-[#76b39d]" aria-hidden="true" />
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
              <p className="text-[#949494]">
                Or in <strong className="text-[#d6d6d6]">Device Manager</strong> →{' '}
                <strong className="text-[#d6d6d6]">Universal Serial Bus devices</strong> → confirm{' '}
                <code className="font-mono text-[#d6d6d6]">MI_02</code> under <em>Details → Hardware Ids</em>{' '}
                → <strong className="text-[#d6d6d6]">Uninstall device</strong> → unplug and replug to restore{' '}
                <code className="font-mono text-[#d6d6d6]">HidUsb</code>.
              </p>
            </div>
          </div>
        ) : (
          <div role="tabpanel" className="mt-4 space-y-4 text-[13px] text-[#d6d6d6]">
            <div className="space-y-3 rounded-xl border border-white/10 bg-[#161616] p-4">
              <div className="flex items-center gap-2 text-sm font-medium text-[#f2f2f2]">
                <Terminal className="h-4 w-4 text-[#a08672]" aria-hidden="true" />
                <h3>udev rule for WebUSB access</h3>
              </div>
              <p>
                Create{' '}
                <code className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[#e5d6c8]">
                  /etc/udev/rules.d/99-dawn-pro.rules
                </code>{' '}
                with the following line so Chromium can access the Dawn Pro without root:
              </p>

              <div className="flex items-center justify-between gap-2.5 rounded-lg border border-white/10 bg-[#111111] p-3">
                <code className="overflow-x-auto font-mono text-[13px] text-[#9bd0bc]">
                  {UDEV_RULE}
                </code>
                <button
                  type="button"
                  onClick={() => void copyText(UDEV_RULE, 'rule')}
                  className="dp-btn dp-btn-secondary min-h-[38px] shrink-0 px-3 py-1.5 text-[13px]"
                >
                  {copiedId === 'rule' ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-[#76b39d]" aria-hidden="true" />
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

            <div className="space-y-3 rounded-xl border border-white/10 bg-[#161616] p-4">
              <h3 className="text-sm font-medium text-[#f2f2f2]">Reload udev rules</h3>
              <p>Run the following command, then unplug and replug your Dawn Pro:</p>
              <div className="flex items-center justify-between gap-2.5 rounded-lg border border-white/10 bg-[#111111] p-3">
                <code className="overflow-x-auto font-mono text-[13px] text-[#e5d6c8]">
                  {UDEV_RELOAD_CMD}
                </code>
                <button
                  type="button"
                  onClick={() => void copyText(UDEV_RELOAD_CMD, 'cmd')}
                  className="dp-btn dp-btn-secondary min-h-[38px] shrink-0 px-3 py-1.5 text-[13px]"
                >
                  {copiedId === 'cmd' ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-[#76b39d]" aria-hidden="true" />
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

        <div className="mt-5 flex justify-end border-t border-white/10 pt-4">
          <button
            type="button"
            onClick={onClose}
            className="dp-btn dp-btn-secondary min-h-[40px]"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
