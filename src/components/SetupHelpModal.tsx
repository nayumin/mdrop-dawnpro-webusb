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
        className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-white/15 bg-[#131720] p-5 text-slate-200 shadow-[0_24px_80px_rgba(0,0,0,0.75)] sm:p-6"
      >
        <div className="flex items-start justify-between gap-4 border-b border-white/10 pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-cyan-400/25 bg-cyan-500/10 text-cyan-300">
              <Usb className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <h2 id="setup-help-title" className="text-base font-semibold text-white">
                WebUSB Driver & Permissions Guide
              </h2>
              <p className="text-xs text-slate-400">
                Moondrop Dawn Pro · VID <code className="font-mono text-slate-300">0x2FC6</code> · PID{' '}
                <code className="font-mono text-slate-300">0xF06A</code>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close setup guide"
            className="rounded-xl border border-white/10 bg-[#0d1017] p-2 text-slate-400 transition hover:border-white/20 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {errorCode === 'windows_driver_required' && (
          <div className="mt-4 rounded-xl border border-amber-500/35 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
            Windows blocked WebUSB access because Interface 2 (<code className="font-mono">MI_02</code>) is
            still bound to <code className="font-mono">HidUsb</code>. Follow the Zadig steps below for{' '}
            <code className="font-mono">MI_02</code> only.
          </div>
        )}

        {/* Platform Tabs */}
        <div
          role="tablist"
          aria-label="Operating system setup guides"
          className="mt-4 grid grid-cols-2 gap-2 rounded-xl border border-white/10 bg-[#0b0d12] p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'windows'}
            onClick={() => setActiveTab('windows')}
            className={`rounded-lg px-3 py-2 text-xs font-semibold transition ${
              activeTab === 'windows'
                ? 'bg-cyan-500/20 text-cyan-100 shadow-sm'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Windows (Zadig MI_02)
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'linux'}
            onClick={() => setActiveTab('linux')}
            className={`rounded-lg px-3 py-2 text-xs font-semibold transition ${
              activeTab === 'linux'
                ? 'bg-cyan-500/20 text-cyan-100 shadow-sm'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Linux (udev rules)
          </button>
        </div>

        {activeTab === 'windows' ? (
          <div role="tabpanel" className="mt-4 space-y-4 text-sm leading-relaxed">
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 text-xs text-rose-100">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-300" aria-hidden="true" />
                <div className="space-y-1">
                  <p className="font-semibold text-rose-200">
                    WARNING: Replace ONLY Interface 2 (MI_02 / 2FC6 F06A 02)
                  </p>
                  <p className="text-rose-100/90">
                    <strong>Never</strong> replace <code className="font-mono">MI_00</code> (
                    <code className="font-mono">CTUAC2</code> audio interface) or the composite parent (
                    <code className="font-mono">usbccgp</code>), or Windows USB audio playback will stop
                    working.
                  </p>
                </div>
              </div>
            </div>

            <div className="space-y-2.5 rounded-xl border border-white/10 bg-[#0d1017] p-4 text-xs text-slate-300">
              <h3 className="text-sm font-semibold text-white">
                Option A: Automated PowerShell Script (Prebuilt libwdi, No Zadig)
              </h3>
              <p>
                Run in PowerShell (auto-elevates via UAC and downloads &amp; SHA-256-verifies{' '}
                <code className="font-mono">dawnpro-winusb.exe</code> — no Zadig or compiler required):
              </p>
              <div className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#0b0d12] p-3">
                <code className="overflow-x-auto font-mono text-[11px] text-cyan-200">
                  {WINDOWS_SETUP_CMD}
                </code>
                <button
                  type="button"
                  onClick={() => void copyText(WINDOWS_SETUP_CMD, 'setup')}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-white/10 bg-[#171d29] px-2.5 py-1.5 text-[11px] font-medium text-slate-200 transition hover:border-cyan-400/40"
                >
                  {copiedId === 'setup' ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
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
              <p className="text-slate-400">
                Running from a GitHub clone locally? Use{' '}
                <code className="font-mono">.\tools\dawnpro-winusb\setup.ps1</code> (supports{' '}
                <code className="font-mono">-Check</code> and <code className="font-mono">-Revert</code>). Or
                open <strong>Option B (Zadig)</strong>: in Zadig open{' '}
                <strong>Options → List All Devices</strong>, pick{' '}
                <strong>MOONDROP Dawn Pro (Interface 2)</strong> (USB ID{' '}
                <code className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-cyan-200">
                  2FC6 F06A 02
                </code>
                , <code className="font-mono">HidUsb</code>), and replace with{' '}
                <code className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-emerald-300">WinUSB</code>.
              </p>
            </div>

            <div className="space-y-2.5 rounded-xl border border-white/10 bg-[#0d1017] p-4 text-xs text-slate-300">
              <h3 className="text-sm font-semibold text-white">How to Revert to Stock Windows Driver</h3>
              <p>Run this one-liner in an <strong>Administrator PowerShell</strong> (built-in Windows tools only):</p>
              <div className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#0b0d12] p-3">
                <code className="overflow-x-auto font-mono text-[11px] text-cyan-200">
                  {WINDOWS_REVERT_CMD}
                </code>
                <button
                  type="button"
                  onClick={() => void copyText(WINDOWS_REVERT_CMD, 'revert')}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-white/10 bg-[#171d29] px-2.5 py-1.5 text-[11px] font-medium text-slate-200 transition hover:border-cyan-400/40"
                >
                  {copiedId === 'revert' ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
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
              <p className="text-slate-400">
                Or in <strong>Device Manager</strong> → <strong>Universal Serial Bus devices</strong> → confirm{' '}
                <code className="font-mono">MI_02</code> under <em>Details → Hardware Ids</em> →{' '}
                <strong>Uninstall device</strong> → unplug and replug to restore <code className="font-mono">HidUsb</code>.
              </p>
            </div>
          </div>
        ) : (
          <div role="tabpanel" className="mt-4 space-y-4 text-xs text-slate-300">
            <div className="rounded-xl border border-white/10 bg-[#0d1017] p-4 space-y-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-white">
                <Terminal className="h-4 w-4 text-cyan-300" aria-hidden="true" />
                <h3>udev Rule for WebUSB Access</h3>
              </div>
              <p>
                Create{' '}
                <code className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-cyan-200">
                  /etc/udev/rules.d/99-dawn-pro.rules
                </code>{' '}
                with the following line so Chromium can access the Dawn Pro without root:
              </p>

              <div className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#0b0d12] p-3">
                <code className="overflow-x-auto font-mono text-[11px] text-emerald-300">
                  {UDEV_RULE}
                </code>
                <button
                  type="button"
                  onClick={() => void copyText(UDEV_RULE, 'rule')}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-white/10 bg-[#171d29] px-2.5 py-1.5 text-[11px] font-medium text-slate-200 transition hover:border-cyan-400/40"
                >
                  {copiedId === 'rule' ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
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

            <div className="rounded-xl border border-white/10 bg-[#0d1017] p-4 space-y-3">
              <h3 className="text-sm font-semibold text-white">Reload udev Rules</h3>
              <p>Run the following command, then unplug and replug your Dawn Pro:</p>
              <div className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#0b0d12] p-3">
                <code className="overflow-x-auto font-mono text-[11px] text-cyan-200">
                  {UDEV_RELOAD_CMD}
                </code>
                <button
                  type="button"
                  onClick={() => void copyText(UDEV_RELOAD_CMD, 'cmd')}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-white/10 bg-[#171d29] px-2.5 py-1.5 text-[11px] font-medium text-slate-200 transition hover:border-cyan-400/40"
                >
                  {copiedId === 'cmd' ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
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
            className="rounded-xl border border-white/10 bg-[#0d1017] px-4 py-2 text-xs font-medium text-slate-200 transition hover:border-white/20 hover:text-white"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
