# DawnPro Web Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build DawnPro Web, a static installable PWA that controls the Moondrop Dawn Pro (`VID 0x2FC6`, `PID 0xF06A`) over pure WebUSB on Windows and Linux with a hardware-inspired dark DAC UI, named presets, validated JSON import/export, and contextual Zadig/udev setup help.

**Architecture:** A pure framework-free TypeScript protocol layer (`src/protocol/`) wraps WebUSB Endpoint 0 vendor control transfers behind a `UsbTransport` interface, serialized 100ms-paced async queue, and volume write coalescer so unit tests run deterministically against `MockDawnProTransport`. A versioned `localStorage` preset store (`src/storage/`) handles CRUD and strict JSON import/export without touching hardware on import. React components (`src/hooks/`, `src/components/`) render a dark anodized audio control panel with contextual Windows/Linux setup guidance and offline PWA caching via `vite-plugin-pwa`.

**Tech Stack:** Vite, React 19, TypeScript, Tailwind CSS v4 (`@tailwindcss/vite`), `vite-plugin-pwa`, `lucide-react`, Vitest, `@testing-library/react`, `@testing-library/jest-dom`, `jsdom`, `@types/w3c-web-usb`.

**Spec:** `docs/superpowers/specs/2026-11-27-dawnpro-web-design.md`

## Global Constraints

- Target hardware is strictly Moondrop Dawn Pro: `VID = 0x2FC6` (`12230`), `PID = 0xF06A` (`61546`).
- Never call `device.claimInterface()` — all three interfaces (`0x01`, `0x01`, `0x03`) are Chromium-protected classes. Call `device.selectConfiguration(1)` only when `device.configuration === null`.
- All control transfers use `requestType: 'vendor'`, `recipient: 'other'`, `value: 0x0000`, `index: 0x09A0`; OUT uses `request: 0xA0`, IN uses `request: 0xA1` with length `7`.
- All USB transfers must run through a single serialized async queue with `100ms` pacing between transfers (configurable in tests).
- `Set Volume` sends `OUT [0xC0, 0xA5, 0x04, VOLUME_TABLE[level]]` → `100ms` → `OUT [0xC0, 0xA5, 0xA2]` (OUT-only, no `IN`).
- `Set Gain` sends `OUT [0xC0, 0xA5, 0x02, value]` → `100ms` → `OUT [0xC0, 0xA5, 0xA2]` → `100ms` → `IN 7 bytes` and updates volume state from `bytes[4]`.
- `VOLUME_TABLE` must match the exact 61-byte lookup table from the spec (`0` = `0xFF`, `60` = `0x00`).
- Windows setup guidance must target **Interface 2 (`MI_02`, USB ID `2FC6 F06A 02`, `HidUsb` → `WinUSB`) ONLY**, explicitly warning users never to replace `MI_00` (`CTUAC2`) or the composite parent (`usbccgp`), and include Device Manager revert steps.
- Linux setup guidance must provide `SUBSYSTEM=="usb", ATTRS{idVendor}=="2fc6", MODE="0666"` in `/etc/udev/rules.d/99-dawn-pro.rules`.
- JSON import/export handles presets only (`{ version: 1, exportedAt, presets }`), merges into `localStorage` with deduplicated IDs/names, never wipes existing presets, and never auto-writes to connected hardware.
- Vite `base` must default to `'./'` (overridable via `VITE_BASE_PATH`) so static `dist/` builds work on GitHub Pages subpaths, Vercel, and local servers.

## Review Focus

1. **Windows `NetworkError` on `controlTransferOut` (`MI_02` still bound to `HidUsb`)**: Must classify as `windows_driver_required` (never leave an unexplained raw DOMException) and auto-surface the Windows Zadig `MI_02` guide while allowing clean retry after driver replacement. (Pinned in Tasks 1, 2, 4, 5.)
2. **Rapid volume dragging (`0 → 60` in <50ms) flooding the 100ms-paced USB queue**: Coalescing must collapse queued intermediate values so only the in-flight write plus the single latest target executes, and each write must keep its `0x04` → `0xA2` pair atomic without interleaving other commands. (Pinned in Task 2.)
3. **Physical unplug mid-transfer or while idle**: `disconnect` events or transfer failures after connecting must transition UI cleanly to `disconnected`, clear stuck busy state, reject pending writes without unhandled rejections, and allow reconnecting when replugged. (Pinned in Tasks 2, 4.)
4. **Malformed or edge-case JSON import (bad enum, fractional/out-of-range volume `-1`/`61`/`24.5`, missing `version`, invalid JSON, or `presets: []`)**: Invalid files must return a clear validation error without modifying existing `localStorage` presets; valid `presets: []` must succeed as a safe no-op without touching existing presets or hardware. (Pinned in Tasks 3, 5.)
5. **Unsupported browser (`navigator.usb` missing) or cancelled WebUSB picker (`NotFoundError`)**: Missing WebUSB must render a clean Chromium-required state without crashing; cancelling the device picker must silently stay disconnected without showing an error banner or opening Zadig help. (Pinned in Tasks 1, 4, 5.)

## File Structure

- Root config & PWA assets: `.gitignore`, `package.json`, `tsconfig.json`, `vite.config.ts`, `index.html`, `src/index.css`, `public/icon.svg`, `public/pwa-192x192.png`, `public/pwa-512x512.png`, `public/apple-touch-icon.png`
- `src/protocol/constants.ts` — USB constants, exact 61-entry `VOLUME_TABLE`, enum types (`FilterMode`, `GainMode`, `LedMode`), `DawnProState`, and pure encode/decode functions
- `src/protocol/errors.ts` — `DawnProErrorCode`, `DawnProError`, and `classifyWebUsbError`
- `src/protocol/transport.ts` — `UsbTransport` interface, `WebUsbTransport`, and `MockDawnProTransport`
- `src/protocol/client.ts` — `DawnProClient` with serialized 100ms queue, volume coalescing, and all 6 protocol operations
- `src/storage/presets.ts` — `Preset`, `PresetExportBundle`, `localStorage` CRUD, strict JSON import validation, and deduplicating merge
- `src/hooks/useDawnPro.ts` — React hook owning WebUSB lifecycle, auto-reconnect, `connect`/`disconnect` listeners, optimistic coalesced volume state, error surfacing, and preset orchestration
- `src/components/HeaderBar.tsx` — Device status bar, Connect/Disconnect, Sync, and Setup Help trigger
- `src/components/VolumeControl.tsx` — Hero tactile 0–60 volume control (interactive arc/slider, `-`/`+` step buttons, keyboard support)
- `src/components/ControlPanel.tsx` — Gain switch, 5-mode CS43131 Filter selector, and 3-mode LED selector with visual indicator
- `src/components/PresetsPanel.tsx` — Named preset cards, Save Current form, optional "Include volume" apply toggle, Rename/Delete, JSON Export/Import
- `src/components/SetupHelpModal.tsx` — OS-tabbed Windows Zadig `MI_02` guide (with safety warning + revert steps) and Linux `udev` copyable guide
- `src/App.tsx` & `src/main.tsx` — Responsive anodized dark DAC dashboard and entry point
- Tests: `src/protocol/constants.test.ts`, `src/protocol/client.test.ts`, `src/storage/presets.test.ts`, `src/hooks/useDawnPro.test.ts`, `src/components/App.test.tsx`

---

### Task 1: Project Scaffold, PWA Setup & Protocol Constants/Errors

**Files:**
- Create: `.gitignore`, `package.json`, `tsconfig.json`, `vite.config.ts`, `index.html`, `src/index.css`, `src/main.tsx`, `src/App.tsx` (minimal placeholder for build check)
- Create: `public/icon.svg`, `public/pwa-192x192.png`, `public/pwa-512x512.png`, `public/apple-touch-icon.png`
- Create: `src/protocol/constants.ts`, `src/protocol/errors.ts`
- Test: `src/protocol/constants.test.ts`

**Interfaces:**
- Consumes: Spec Section 3 constants and byte tables.
- Produces:
  - `src/protocol/constants.ts`:
    - `DAWN_PRO_VID = 0x2fc6`, `DAWN_PRO_PID = 0xf06a`, `USB_REQUEST_OUT = 0xa0`, `USB_REQUEST_IN = 0xa1`, `USB_W_VALUE = 0x0000`, `USB_W_INDEX = 0x09a0`, `USB_DATA_LENGTH = 7`, `DEFAULT_TRANSFER_DELAY_MS = 100`, `VOLUME_MIN = 0`, `VOLUME_MAX = 60`, `VOLUME_TABLE: readonly number[]`
    - `CMD_READ_SETTINGS = [0xc0, 0xa5, 0xa3]`, `CMD_READ_VOLUME = [0xc0, 0xa5, 0xa2]`, `CMD_SET_FILTER = 0x01`, `CMD_SET_GAIN = 0x02`, `CMD_SET_VOLUME = 0x04`, `CMD_SET_LED = 0x06`
    - Types: `FilterMode`, `GainMode`, `LedMode`, `DawnProState = { volume: number; gain: GainMode; filter: FilterMode; led: LedMode }`
    - Option arrays: `FILTER_OPTIONS`, `GAIN_OPTIONS`, `LED_OPTIONS`
    - Helpers: `volumeToByte(level: number): number`, `byteToVolume(raw: number): number`, `filterToByte(filter: FilterMode): number`, `byteToFilter(raw: number): FilterMode`, `gainToByte(gain: GainMode): number`, `byteToGain(raw: number): GainMode`, `ledToByte(led: LedMode): number`, `byteToLed(raw: number): LedMode`, `decodeSettingsResponse(bytes: Uint8Array): { filter: FilterMode; gain: GainMode; led: LedMode }`, `decodeVolumeResponse(bytes: Uint8Array): number`
  - `src/protocol/errors.ts`:
    - `type DawnProErrorCode = 'unsupported_browser' | 'no_device_selected' | 'windows_driver_required' | 'transfer_failed' | 'disconnected' | 'invalid_response'`
    - `class DawnProError extends Error { readonly code: DawnProErrorCode; readonly cause?: unknown; constructor(code: DawnProErrorCode, message: string, cause?: unknown) }`
    - `classifyWebUsbError(error: unknown, context: 'request' | 'open' | 'transfer', isWindows?: boolean): DawnProError`

- [ ] **Step 1: Initialize git repo and scaffold Vite + React + TypeScript + Tailwind v4 + `vite-plugin-pwa` + Vitest**
  - Run `git init` in `c:\Users\nayumi\Desktop\dawnpro_web`.
  - Create `.gitignore` (`node_modules`, `dist`, `dev-dist`, `.vite`, `coverage`).
  - Create `package.json` with scripts (`dev`, `build`, `preview`, `test`, `test:watch`, `typecheck`), dependencies (`react`, `react-dom`, `lucide-react`), and devDependencies (`vite`, `@vitejs/plugin-react`, `typescript`, `tailwindcss`, `@tailwindcss/vite`, `vite-plugin-pwa`, `vitest`, `@testing-library/react`, `@testing-library/jest-dom`, `jsdom`, `@types/react`, `@types/react-dom`, `@types/w3c-web-usb`, `@types/node`).
  - Install dependencies via `npm install`.
  - Create `tsconfig.json` (strict mode, `types: ["w3c-web-usb", "vitest/globals"]`), `vite.config.ts` (React + Tailwind v4 + `VitePWA` with `registerType: 'autoUpdate'`, standalone manifest, `#0b0d12` theme/background, `base: process.env.VITE_BASE_PATH || './'`, Vitest `jsdom` environment), `index.html`, `src/index.css`, minimal placeholder `src/App.tsx` + `src/main.tsx`, and minimalist dark DAC `public/icon.svg` + valid PNG icons (`pwa-192x192.png`, `pwa-512x512.png`, `apple-touch-icon.png` generated cleanly via a one-off Node zlib script).

- [ ] **Step 2: Write the failing unit tests in `src/protocol/constants.test.ts`**

```ts
import { describe, expect, it } from 'vitest';
import {
  DAWN_PRO_PID,
  DAWN_PRO_VID,
  VOLUME_TABLE,
  byteToFilter,
  byteToGain,
  byteToLed,
  byteToVolume,
  decodeSettingsResponse,
  decodeVolumeResponse,
  filterToByte,
  gainToByte,
  ledToByte,
  volumeToByte,
} from './constants';
import { DawnProError, classifyWebUsbError } from './errors';

describe('protocol constants and codecs', () => {
  it('defines exact Dawn Pro VID/PID and 61-entry volume table', () => {
    expect(DAWN_PRO_VID).toBe(0x2fc6);
    expect(DAWN_PRO_PID).toBe(0xf06a);
    expect(VOLUME_TABLE).toHaveLength(61);
    expect(VOLUME_TABLE[0]).toBe(0xff);
    expect(VOLUME_TABLE[24]).toBe(0x48);
    expect(VOLUME_TABLE[60]).toBe(0x00);
  });

  it('round-trips all 61 volume steps and clamps out-of-range inputs', () => {
    for (let level = 0; level <= 60; level++) {
      expect(byteToVolume(volumeToByte(level))).toBe(level);
    }
    expect(volumeToByte(-5)).toBe(0xff);
    expect(volumeToByte(99)).toBe(0x00);
    expect(byteToVolume(0x99)).toBe(0);
  });

  it('decodes live spike responses verbatim', () => {
    const settings = decodeSettingsResponse(
      new Uint8Array([0xa0, 0xa5, 0xa3, 0x03, 0x01, 0x02, 0x00])
    );
    expect(settings).toEqual({
      filter: 'Slow Roll-Off Phase Compensated',
      gain: 'High',
      led: 'Off',
    });
    expect(
      decodeVolumeResponse(
        new Uint8Array([0xa0, 0xa5, 0xa2, 0x00, 0x48, 0x00, 0x00])
      )
    ).toBe(24);
  });

  it('throws invalid_response for truncated responses or unknown enum bytes', () => {
    expect(() => decodeSettingsResponse(new Uint8Array([0xa0, 0xa5]))).toThrow(DawnProError);
    expect(() => byteToFilter(9)).toThrow(DawnProError);
    expect(() => byteToGain(2)).toThrow(DawnProError);
    expect(() => byteToLed(5)).toThrow(DawnProError);
  });

  it('encodes filter, gain, and LED modes accurately', () => {
    expect(filterToByte('Fast Roll-Off Low Latency')).toBe(0);
    expect(filterToByte('Non-Oversampling')).toBe(4);
    expect(gainToByte('Low')).toBe(0);
    expect(gainToByte('High')).toBe(1);
    expect(ledToByte('On')).toBe(0);
    expect(ledToByte('Temporarily Off')).toBe(1);
    expect(ledToByte('Off')).toBe(2);
  });
});

describe('classifyWebUsbError', () => {
  it('classifies picker cancel as no_device_selected', () => {
    const err = new DOMException('No device selected.', 'NotFoundError');
    expect(classifyWebUsbError(err, 'request', true).code).toBe('no_device_selected');
  });

  it('classifies Windows transfer NetworkError as windows_driver_required', () => {
    const err = new DOMException('A transfer error has occurred.', 'NetworkError');
    expect(classifyWebUsbError(err, 'transfer', true).code).toBe('windows_driver_required');
  });

  it('classifies non-Windows transfer NetworkError as transfer_failed', () => {
    const err = new DOMException('A transfer error has occurred.', 'NetworkError');
    expect(classifyWebUsbError(err, 'transfer', false).code).toBe('transfer_failed');
  });

  it('classifies disconnected device errors as disconnected', () => {
    const err = new DOMException('The device was disconnected.', 'NetworkError');
    expect(classifyWebUsbError(err, 'transfer', true).code).toBe('disconnected');
  });
});
```

- [ ] **Step 3: Run test to verify it fails**
  - Run: `npx vitest run src/protocol/constants.test.ts`
  - Expected: FAIL (`Cannot find module './constants'`).

- [ ] **Step 4: Implement `src/protocol/constants.ts` and `src/protocol/errors.ts`**
  - Implement all exported constants, exact 61-byte `VOLUME_TABLE`, typed enums (`FilterMode`, `GainMode`, `LedMode`), `decodeSettingsResponse` / `decodeVolumeResponse`, and `DawnProError` / `classifyWebUsbError`.
  - In `classifyWebUsbError`: inspect `error.name` and lowercase `error.message`; match `disconnected` / `not found` (on open/transfer) → `'disconnected'`, `NotFoundError` on `'request'` → `'no_device_selected'`, `NetworkError` / `SecurityError` on `'transfer'` or `'open'` when `isWindows` is true (and message does not indicate disconnect) → `'windows_driver_required'`, otherwise `'transfer_failed'`.

- [ ] **Step 5: Run tests, typecheck, and build to verify Task 1**
  - Run: `npx vitest run src/protocol/constants.test.ts && npx tsc --noEmit && npm run build`
  - Expected: All tests PASS, zero TS errors, `dist/` built cleanly with `manifest.webmanifest` and service worker.

- [ ] **Step 6: Commit**
  - Run: `git add . && git commit -m "chore: scaffold Vite PWA project and add Dawn Pro protocol constants"`

---

### Task 2: WebUSB Transport, Mock Hardware & Serialized `DawnProClient`

**Files:**
- Create: `src/protocol/transport.ts`, `src/protocol/client.ts`
- Test: `src/protocol/client.test.ts`

**Interfaces:**
- Consumes: `src/protocol/constants.ts`, `src/protocol/errors.ts`.
- Produces:
  - `src/protocol/transport.ts`:
    - `interface UsbTransport { readonly productName: string; readonly opened: boolean; open(): Promise<void>; close(): Promise<void>; controlTransferOut(setup: USBControlTransferParameters, data: Uint8Array): Promise<void>; controlTransferIn(setup: USBControlTransferParameters, length: number): Promise<Uint8Array>; }`
    - `class WebUsbTransport implements UsbTransport` (wraps `USBDevice`; calls `selectConfiguration(1)` only if `device.configuration === null`; never calls `claimInterface()`; wraps errors with `classifyWebUsbError`)
    - `class MockDawnProTransport implements UsbTransport` (emulates Dawn Pro state, logs all transfers, supports `injectError`, `gainVolumeDelta` / `volumeOnGainChange`, and `disconnect()`)
  - `src/protocol/client.ts`:
    - `interface DawnProClientOptions { delayMs?: number }`
    - `class DawnProClient`:
      - `constructor(transport: UsbTransport, options?: DawnProClientOptions)`
      - `connect(): Promise<DawnProState>`
      - `disconnect(): Promise<void>`
      - `readSettings(): Promise<{ filter: FilterMode; gain: GainMode; led: LedMode }>`
      - `readVolume(): Promise<number>`
      - `readAll(): Promise<DawnProState>`
      - `setFilter(filter: FilterMode): Promise<void>`
      - `setGain(gain: GainMode): Promise<number>` (returns updated hardware volume from single `0xA2` + `IN 7` read)
      - `setVolume(level: number): Promise<void>` (coalesces pending volume targets; each executed write sends `0x04` → delay → `0xA2` OUT-only)
      - `setLed(led: LedMode): Promise<void>`
      - `applySettings(settings: DawnProState, options?: { includeVolume?: boolean }): Promise<DawnProState>`

- [ ] **Step 1: Write the failing unit tests in `src/protocol/client.test.ts`**

```ts
import { describe, expect, it, vi } from 'vitest';
import { DawnProClient } from './client';
import { MockDawnProTransport, WebUsbTransport } from './transport';
import { DawnProError } from './errors';

describe('WebUsbTransport', () => {
  it('opens without claiming any interface and only calls selectConfiguration when null', async () => {
    const fakeDevice = {
      productName: 'MOONDROP Dawn Pro',
      opened: false,
      configuration: { configurationValue: 1 },
      open: vi.fn(async () => { fakeDevice.opened = true; }),
      close: vi.fn(async () => { fakeDevice.opened = false; }),
      selectConfiguration: vi.fn(async () => {}),
      claimInterface: vi.fn(async () => {}),
      controlTransferOut: vi.fn(async () => ({ status: 'ok', bytesWritten: 3 })),
      controlTransferIn: vi.fn(async () => ({ status: 'ok', data: new DataView(new Uint8Array(7).buffer) })),
    } as unknown as USBDevice;

    const transport = new WebUsbTransport(fakeDevice, true);
    await transport.open();
    expect(fakeDevice.selectConfiguration).not.toHaveBeenCalled();
    expect(fakeDevice.claimInterface).not.toHaveBeenCalled();
  });

  it('classifies Windows transfer NetworkError as windows_driver_required', async () => {
    const fakeDevice = {
      productName: 'MOONDROP Dawn Pro',
      opened: true,
      configuration: { configurationValue: 1 },
      open: vi.fn(async () => {}),
      close: vi.fn(async () => {}),
      controlTransferOut: vi.fn(async () => {
        throw new DOMException('A transfer error has occurred.', 'NetworkError');
      }),
    } as unknown as USBDevice;

    const transport = new WebUsbTransport(fakeDevice, true);
    await expect(
      transport.controlTransferOut(
        { requestType: 'vendor', recipient: 'other', request: 0xa0, value: 0, index: 0x09a0 },
        new Uint8Array([0xc0, 0xa5, 0xa3])
      )
    ).rejects.toMatchObject({ code: 'windows_driver_required' });
  });
});

describe('DawnProClient', () => {
  it('reads initial hardware state on connect with exact DawnPro-GUI bytes', async () => {
    const mock = new MockDawnProTransport({
      filter: 'Slow Roll-Off Phase Compensated',
      gain: 'High',
      led: 'Off',
      volume: 24,
    });
    const client = new DawnProClient(mock, { delayMs: 0 });
    const state = await client.connect();

    expect(state).toEqual({
      filter: 'Slow Roll-Off Phase Compensated',
      gain: 'High',
      led: 'Off',
      volume: 24,
    });
    expect(mock.log.map((e) => [e.dir, e.request, e.bytes])).toEqual([
      ['out', 0xa0, [0xc0, 0xa5, 0xa3]],
      ['in', 0xa1, 7],
      ['out', 0xa0, [0xc0, 0xa5, 0xa2]],
      ['in', 0xa1, 7],
    ]);
  });

  it('setVolume sends 0x04 followed by OUT-only 0xA2 refresh (no IN)', async () => {
    const mock = new MockDawnProTransport();
    const client = new DawnProClient(mock, { delayMs: 0 });
    await client.connect();
    mock.clearLog();

    await client.setVolume(24);
    expect(mock.log.map((e) => [e.dir, e.request, e.bytes])).toEqual([
      ['out', 0xa0, [0xc0, 0xa5, 0x04, 0x48]],
      ['out', 0xa0, [0xc0, 0xa5, 0xa2]],
    ]);
  });

  it('setGain sends 0x02 followed by single 0xA2 + IN 7 and returns updated volume', async () => {
    const mock = new MockDawnProTransport({ gain: 'Low', volume: 30, volumeOnGainChange: 22 });
    const client = new DawnProClient(mock, { delayMs: 0 });
    await client.connect();
    mock.clearLog();

    const updatedVolume = await client.setGain('High');
    expect(updatedVolume).toBe(22);
    expect(mock.log.map((e) => [e.dir, e.request, e.bytes])).toEqual([
      ['out', 0xa0, [0xc0, 0xa5, 0x02, 0x01]],
      ['out', 0xa0, [0xc0, 0xa5, 0xa2]],
      ['in', 0xa1, 7],
    ]);
  });

  it('coalesces rapid volume drags without interleaving other commands', async () => {
    const mock = new MockDawnProTransport({ volume: 10 });
    const client = new DawnProClient(mock, { delayMs: 10 });
    await client.connect();
    mock.clearLog();

    const p1 = client.setVolume(15);
    const p2 = client.setVolume(20);
    const p3 = client.setVolume(25);
    const p4 = client.setVolume(40);
    const pLed = client.setLed('Off');
    await Promise.all([p1, p2, p3, p4, pLed]);

    const volumePayloads = mock.log
      .filter((e) => e.dir === 'out' && Array.isArray(e.bytes) && e.bytes[2] === 0x04)
      .map((e) => (e.bytes as number[])[3]);
    expect(volumePayloads.length).toBeLessThanOrEqual(2);
    expect(volumePayloads[volumePayloads.length - 1]).toBe(0x28); // level 40
    expect(mock.state.led).toBe('Off');
  });

  it('rejects cleanly when unplugged mid-transfer and recovers after reconnect', async () => {
    const mock = new MockDawnProTransport();
    const client = new DawnProClient(mock, { delayMs: 0 });
    await client.connect();

    mock.injectError(new DawnProError('disconnected', 'Device disconnected'));
    await expect(client.setFilter('Non-Oversampling')).rejects.toMatchObject({ code: 'disconnected' });

    mock.injectError(null);
    const state = await client.readAll();
    expect(state.volume).toBeTypeOf('number');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**
  - Run: `npx vitest run src/protocol/client.test.ts`
  - Expected: FAIL (`Cannot find module './client'`).

- [ ] **Step 3: Implement `src/protocol/transport.ts` and `src/protocol/client.ts`**
  - Implement `WebUsbTransport` (ensuring `recipient: 'other'`, `requestType: 'vendor'`, no `claimInterface()`, `selectConfiguration(1)` only when `configuration === null`).
  - Implement `MockDawnProTransport` with stateful registers, transfer `log`, `clearLog()`, `injectError()`, and optional `volumeOnGainChange`.
  - Implement `DawnProClient` with a single FIFO promise chain (`enqueue`), `delayMs` pacing between transfers, and latest-wins pending volume coalescing (so rapid calls while a volume write is pending collapse into a single write for the newest level, resolving all superseded callers once the coalesced write completes, and keeping each `0x04` → delay → `0xA2` atomic).
  - In `applySettings(settings, { includeVolume = true })`: apply Filter, LED, Gain, and (if `includeVolume`) Volume sequentially through the queue, returning the final `DawnProState`.

- [ ] **Step 4: Run tests and typecheck to verify Task 2**
  - Run: `npx vitest run src/protocol/ && npx tsc --noEmit`
  - Expected: All protocol tests PASS with zero TS errors.

- [ ] **Step 5: Commit**
  - Run: `git add src/protocol/ && git commit -m "feat(protocol): add WebUSB transport, mock hardware, and serialized DawnProClient"`

---

### Task 3: Presets `localStorage` Store & Validated JSON Import/Export

**Files:**
- Create: `src/storage/presets.ts`
- Test: `src/storage/presets.test.ts`

**Interfaces:**
- Consumes: `FilterMode`, `GainMode`, `LedMode`, `DawnProState`, `FILTER_OPTIONS`, `GAIN_OPTIONS`, `LED_OPTIONS`, `VOLUME_MIN`, `VOLUME_MAX` from `src/protocol/constants.ts`.
- Produces:
  - `src/storage/presets.ts`:
    - `STORAGE_KEY = 'dawnpro_web_presets_v1'`
    - `interface Preset extends DawnProState { id: string; name: string; createdAt: string }`
    - `interface PresetExportBundle { version: 1; exportedAt: string; presets: Preset[] }`
    - `type ImportResult = { ok: true; presets: Preset[]; importedCount: number; message: string } | { ok: false; error: string }`
    - `loadPresets(storage?: Storage): Preset[]`
    - `savePresets(presets: Preset[], storage?: Storage): void`
    - `createPreset(name: string, settings: DawnProState): Preset`
    - `renamePreset(presets: Preset[], id: string, newName: string): Preset[]`
    - `deletePreset(presets: Preset[], id: string): Preset[]`
    - `exportPresetsJson(presets: Preset[]): string`
    - `importPresetsJson(existing: Preset[], rawJson: string): ImportResult`

- [ ] **Step 1: Write the failing unit tests in `src/storage/presets.test.ts`**

```ts
import { beforeEach, describe, expect, it } from 'vitest';
import {
  STORAGE_KEY,
  createPreset,
  deletePreset,
  exportPresetsJson,
  importPresetsJson,
  loadPresets,
  renamePreset,
  savePresets,
} from './presets';

const sampleState = {
  filter: 'Slow Roll-Off Phase Compensated' as const,
  gain: 'High' as const,
  led: 'Off' as const,
  volume: 24,
};

describe('presets storage and JSON import/export', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('saves, loads, renames, and deletes presets cleanly', () => {
    const p1 = createPreset('IEM Night', sampleState);
    savePresets([p1]);
    expect(loadPresets()).toHaveLength(1);

    const renamed = renamePreset(loadPresets(), p1.id, 'IEM Quiet');
    expect(renamed[0].name).toBe('IEM Quiet');

    const afterDelete = deletePreset(renamed, p1.id);
    expect(afterDelete).toHaveLength(0);
  });

  it('recovers gracefully from corrupt localStorage JSON', () => {
    localStorage.setItem(STORAGE_KEY, '{not valid json');
    expect(loadPresets()).toEqual([]);
  });

  it('exports versioned JSON and merges imports without wiping existing presets', () => {
    const existing = [createPreset('Desk', sampleState)];
    const exported = exportPresetsJson(existing);
    const parsed = JSON.parse(exported);
    expect(parsed.version).toBe(1);
    expect(parsed.presets).toHaveLength(1);

    const result = importPresetsJson(existing, exported);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.importedCount).toBe(1);
      expect(result.presets).toHaveLength(2);
      expect(result.presets[0].id).toBe(existing[0].id);
      expect(result.presets[1].id).not.toBe(existing[0].id);
      expect(result.presets[1].name).toBe('Desk (imported)');
    }
  });

  it('treats valid empty presets array as a harmless no-op', () => {
    const existing = [createPreset('Desk', sampleState)];
    const result = importPresetsJson(
      existing,
      JSON.stringify({ version: 1, exportedAt: '2026-11-27T00:00:00Z', presets: [] })
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.importedCount).toBe(0);
      expect(result.presets).toEqual(existing);
    }
  });

  it.each([
    ['invalid JSON', '{bad'],
    ['missing version', JSON.stringify({ presets: [] })],
    ['wrong version', JSON.stringify({ version: 2, presets: [] })],
    ['non-integer volume', JSON.stringify({ version: 1, presets: [{ name: 'A', ...sampleState, volume: 24.5 }] })],
    ['out-of-range volume', JSON.stringify({ version: 1, presets: [{ name: 'A', ...sampleState, volume: 61 }] })],
    ['negative volume', JSON.stringify({ version: 1, presets: [{ name: 'A', ...sampleState, volume: -1 }] })],
    ['invalid filter', JSON.stringify({ version: 1, presets: [{ name: 'A', ...sampleState, filter: 'Fake' }] })],
    ['invalid gain', JSON.stringify({ version: 1, presets: [{ name: 'A', ...sampleState, gain: 'Turbo' }] })],
    ['invalid led', JSON.stringify({ version: 1, presets: [{ name: 'A', ...sampleState, led: 'Blink' }] })],
    ['blank name', JSON.stringify({ version: 1, presets: [{ name: '   ', ...sampleState }] })],
  ])('rejects invalid import payload (%s) without corrupting existing presets', (_label, raw) => {
    const existing = [createPreset('Keep Me', sampleState)];
    const result = importPresetsJson(existing, raw);
    expect(result.ok).toBe(false);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**
  - Run: `npx vitest run src/storage/presets.test.ts`
  - Expected: FAIL (`Cannot find module './presets'`).

- [ ] **Step 3: Implement `src/storage/presets.ts`**
  - Validate `version === 1`, `Array.isArray(presets)`, non-empty trimmed `name`, valid `filter`/`gain`/`led` membership in option constants, and `Number.isInteger(volume) && volume >= 0 && volume <= 60`.
  - Generate fresh unique IDs on collision (`crypto.randomUUID()` with fallback) and deduplicate names (`Name (imported)`, `Name (imported 2)`, etc.).

- [ ] **Step 4: Run tests and typecheck to verify Task 3**
  - Run: `npx vitest run src/storage/presets.test.ts && npx tsc --noEmit`
  - Expected: PASS with zero TS errors.

- [ ] **Step 5: Commit**
  - Run: `git add src/storage/ && git commit -m "feat(storage): add localStorage preset store and strict JSON import/export"`

---

### Task 4: `useDawnPro` Lifecycle Hook & Core Hardware Controls

**Files:**
- Create: `src/hooks/useDawnPro.ts`, `src/components/HeaderBar.tsx`, `src/components/VolumeControl.tsx`, `src/components/ControlPanel.tsx`
- Test: `src/hooks/useDawnPro.test.ts`

**Interfaces:**
- Consumes: `src/protocol/constants.ts`, `src/protocol/errors.ts`, `src/protocol/transport.ts`, `src/protocol/client.ts`, `src/storage/presets.ts`.
- Produces:
  - `src/hooks/useDawnPro.ts`:
    - `type ConnectionStatus = 'unsupported' | 'disconnected' | 'connecting' | 'connected'`
    - `interface UseDawnProReturn { status: ConnectionStatus; deviceName: string; isBusy: boolean; state: DawnProState | null; error: DawnProError | null; showSetupHelp: boolean; setShowSetupHelp: (open: boolean) => void; clearError: () => void; connect: () => Promise<void>; disconnect: () => Promise<void>; sync: () => Promise<void>; setVolume: (level: number) => void; setGain: (gain: GainMode) => Promise<void>; setFilter: (filter: FilterMode) => Promise<void>; setLed: (led: LedMode) => Promise<void>; presets: Preset[]; saveCurrentAsPreset: (name: string) => void; applyPreset: (preset: Preset, includeVolume: boolean) => Promise<void>; renamePresetById: (id: string, name: string) => void; deletePresetById: (id: string) => void; exportPresets: () => string; importPresets: (rawJson: string) => ImportResult; }`
    - `useDawnPro(options?: { usb?: USB; createTransport?: (device: USBDevice) => UsbTransport; delayMs?: number }): UseDawnProReturn`
  - `src/components/HeaderBar.tsx`: `HeaderBar(props: { status: ConnectionStatus; deviceName: string; isBusy: boolean; onConnect: () => void; onDisconnect: () => void; onSync: () => void; onOpenHelp: () => void })`
  - `src/components/VolumeControl.tsx`: `VolumeControl(props: { volume: number; disabled: boolean; onChange: (level: number) => void })`
  - `src/components/ControlPanel.tsx`: `ControlPanel(props: { state: DawnProState; disabled: boolean; onGainChange: (gain: GainMode) => void; onFilterChange: (filter: FilterMode) => void; onLedChange: (led: LedMode) => void })`

- [ ] **Step 1: Write the failing hook tests in `src/hooks/useDawnPro.test.ts`**

```tsx
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useDawnPro } from './useDawnPro';
import { MockDawnProTransport } from '../protocol/transport';
import { DawnProError } from '../protocol/errors';

function createFakeUsb(initialDevices: USBDevice[] = []) {
  const listeners = new Map<string, Set<(e: USBConnectionEvent) => void>>();
  return {
    getDevices: vi.fn(async () => initialDevices),
    requestDevice: vi.fn(async () => initialDevices[0]),
    addEventListener: vi.fn((type: string, cb: (e: USBConnectionEvent) => void) => {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type)!.add(cb);
    }),
    removeEventListener: vi.fn((type: string, cb: (e: USBConnectionEvent) => void) => {
      listeners.get(type)?.delete(cb);
    }),
    emit(type: string, device: USBDevice) {
      listeners.get(type)?.forEach((cb) => cb({ device } as USBConnectionEvent));
    },
  };
}

describe('useDawnPro', () => {
  it('reports unsupported status when WebUSB is unavailable', () => {
    const { result } = renderHook(() => useDawnPro({ usb: undefined }));
    expect(result.current.status).toBe('unsupported');
  });

  it('auto-reconnects previously paired Dawn Pro and reacts to physical unplug', async () => {
    const fakeDevice = { vendorId: 0x2fc6, productId: 0xf06a, productName: 'MOONDROP Dawn Pro' } as USBDevice;
    const usb = createFakeUsb([fakeDevice]);
    const mock = new MockDawnProTransport({ volume: 24, gain: 'High', led: 'Off', filter: 'Slow Roll-Off Phase Compensated' });

    const { result } = renderHook(() =>
      useDawnPro({ usb: usb as unknown as USB, createTransport: () => mock, delayMs: 0 })
    );

    await waitFor(() => expect(result.current.status).toBe('connected'));
    expect(result.current.state?.volume).toBe(24);

    act(() => usb.emit('disconnect', fakeDevice));
    expect(result.current.status).toBe('disconnected');
    expect(result.current.isBusy).toBe(false);
  });

  it('silently stays disconnected when user cancels requestDevice picker', async () => {
    const usb = createFakeUsb([]);
    usb.requestDevice.mockRejectedValueOnce(new DOMException('No device selected.', 'NotFoundError'));

    const { result } = renderHook(() => useDawnPro({ usb: usb as unknown as USB, delayMs: 0 }));
    await act(async () => {
      await result.current.connect();
    });
    expect(result.current.status).toBe('disconnected');
    expect(result.current.error).toBeNull();
    expect(result.current.showSetupHelp).toBe(false);
  });

  it('auto-opens setup help when windows_driver_required occurs', async () => {
    const fakeDevice = { vendorId: 0x2fc6, productId: 0xf06a, productName: 'MOONDROP Dawn Pro' } as USBDevice;
    const usb = createFakeUsb([]);
    usb.requestDevice.mockResolvedValueOnce(fakeDevice);
    const mock = new MockDawnProTransport();
    mock.injectError(new DawnProError('windows_driver_required', 'WinUSB required on MI_02'));

    const { result } = renderHook(() =>
      useDawnPro({ usb: usb as unknown as USB, createTransport: () => mock, delayMs: 0 })
    );
    await act(async () => {
      await result.current.connect();
    });
    expect(result.current.error?.code).toBe('windows_driver_required');
    expect(result.current.showSetupHelp).toBe(true);
  });

  it('updates displayed volume when switching gain changes hardware volume', async () => {
    const fakeDevice = { vendorId: 0x2fc6, productId: 0xf06a, productName: 'MOONDROP Dawn Pro' } as USBDevice;
    const usb = createFakeUsb([fakeDevice]);
    const mock = new MockDawnProTransport({ gain: 'Low', volume: 30, volumeOnGainChange: 18 });

    const { result } = renderHook(() =>
      useDawnPro({ usb: usb as unknown as USB, createTransport: () => mock, delayMs: 0 })
    );
    await waitFor(() => expect(result.current.status).toBe('connected'));

    await act(async () => {
      await result.current.setGain('High');
    });
    expect(result.current.state?.gain).toBe('High');
    expect(result.current.state?.volume).toBe(18);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**
  - Run: `npx vitest run src/hooks/useDawnPro.test.ts`
  - Expected: FAIL (`Cannot find module './useDawnPro'`).

- [ ] **Step 3: Implement `src/hooks/useDawnPro.ts`, `src/components/HeaderBar.tsx`, `src/components/VolumeControl.tsx`, and `src/components/ControlPanel.tsx`**
  - In `useDawnPro`: check `options?.usb` (defaulting to `typeof navigator !== 'undefined' ? navigator.usb : undefined` only when `options` omits `usb` via `'usb' in (options ?? {})`); subscribe to `connect`/`disconnect` USB events; refresh on `window` `focus` when connected and idle; optimistically update `state.volume` while sending coalesced writes through `DawnProClient`; on `windows_driver_required`, set `error` and `showSetupHelp(true)`; on `no_device_selected`, leave `error = null` and `showSetupHelp = false`.
  - Design `HeaderBar`, `VolumeControl` (anodized dark rotary arc/dial + accessible range slider + `-`/`+` buttons + `0–60` monospace readout + keyboard arrows/Home/End), and `ControlPanel` (tactile Low/High Gain toggle, 5 CS43131 Filter cards with short plain-language hints, and 3-way LED switch with glowing/dim/off indicator dot) in a cohesive dark metallic DAC aesthetic.

- [ ] **Step 4: Run tests and typecheck to verify Task 4**
  - Run: `npx vitest run src/hooks/useDawnPro.test.ts && npx tsc --noEmit`
  - Expected: All hook tests PASS, zero TS errors.

- [ ] **Step 5: Commit**
  - Run: `git add src/hooks/ src/components/HeaderBar.tsx src/components/VolumeControl.tsx src/components/ControlPanel.tsx && git commit -m "feat(ui): add useDawnPro lifecycle hook and core DAC control components"`

---

### Task 5: Presets Panel, Setup Help Modal, App Composition & Final Verification

**Files:**
- Create: `src/components/PresetsPanel.tsx`, `src/components/SetupHelpModal.tsx`
- Modify: `src/App.tsx`, `src/main.tsx`, `src/index.css`
- Test: `src/components/App.test.tsx`

**Interfaces:**
- Consumes: `useDawnPro` (`src/hooks/useDawnPro.ts`), `HeaderBar`, `VolumeControl`, `ControlPanel`, `Preset`, `ImportResult`.
- Produces: Complete runnable DawnPro Web PWA in `src/App.tsx`.

- [ ] **Step 1: Write the failing component/integration tests in `src/components/App.test.tsx`**

```tsx
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import { MockDawnProTransport } from '../protocol/transport';
import { DawnProError } from '../protocol/errors';

describe('App integration', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('shows Chromium compatibility notice when WebUSB is missing', () => {
    render(<App usbOverride={undefined} />);
    expect(screen.getByText(/WebUSB/i)).toBeInTheDocument();
    expect(screen.getByText(/Chrome|Edge/i)).toBeInTheDocument();
  });

  it('renders live DAC state, saves and applies a preset, and never writes hardware on JSON import', async () => {
    const fakeDevice = { vendorId: 0x2fc6, productId: 0xf06a, productName: 'MOONDROP Dawn Pro' } as USBDevice;
    const mock = new MockDawnProTransport({
      filter: 'Slow Roll-Off Phase Compensated',
      gain: 'High',
      led: 'Off',
      volume: 24,
    });
    const fakeUsb = {
      getDevices: vi.fn(async () => [fakeDevice]),
      requestDevice: vi.fn(async () => fakeDevice),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    } as unknown as USB;

    render(<App usbOverride={fakeUsb} createTransport={() => mock} delayMs={0} />);

    await waitFor(() => expect(screen.getByText('24')).toBeInTheDocument());

    fireEvent.change(screen.getByPlaceholderText(/preset name/i), { target: { value: 'Night IEM' } });
    fireEvent.click(screen.getByRole('button', { name: /save preset/i }));
    expect(screen.getByText('Night IEM')).toBeInTheDocument();

    mock.clearLog();
    const jsonFile = new File(
      [JSON.stringify({
        version: 1,
        exportedAt: '2026-11-27T00:00:00Z',
        presets: [{ name: 'Desk', filter: 'Non-Oversampling', gain: 'Low', led: 'On', volume: 55 }],
      })],
      'presets.json',
      { type: 'application/json' }
    );
    const input = screen.getByLabelText(/import json/i) as HTMLInputElement;
    fireEvent.change(input, { target: { files: [jsonFile] } });

    await waitFor(() => expect(screen.getByText('Desk')).toBeInTheDocument());
    expect(mock.log).toHaveLength(0); // Import never triggers USB writes
  });

  it('opens Windows Zadig MI_02 help modal automatically on windows_driver_required', async () => {
    const fakeDevice = { vendorId: 0x2fc6, productId: 0xf06a, productName: 'MOONDROP Dawn Pro' } as USBDevice;
    const mock = new MockDawnProTransport();
    mock.injectError(new DawnProError('windows_driver_required', 'WinUSB needed'));
    const fakeUsb = {
      getDevices: vi.fn(async () => []),
      requestDevice: vi.fn(async () => fakeDevice),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    } as unknown as USB;

    render(<App usbOverride={fakeUsb} createTransport={() => mock} delayMs={0} />);
    fireEvent.click(screen.getByRole('button', { name: /connect dawn pro/i }));

    await waitFor(() => expect(screen.getByText(/MI_02/i)).toBeInTheDocument());
    expect(screen.getByText(/CTUAC2/i)).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**
  - Run: `npx vitest run src/components/App.test.tsx`
  - Expected: FAIL (placeholder `App` does not implement props or UI).

- [ ] **Step 3: Implement `src/components/PresetsPanel.tsx`, `src/components/SetupHelpModal.tsx`, and complete `src/App.tsx`**
  - `PresetsPanel`: Save Current form (disabled when disconnected), preset cards displaying Name + Volume + Gain + Filter + LED clearly before applying, "Include volume" checkbox (default checked), Apply / Rename / Delete buttons, Export JSON button (triggers `.json` file download), Import JSON file input (`aria-label="Import JSON"`) reading file text and displaying inline success/error status.
  - `SetupHelpModal`: Accessible dialog with Windows / Linux tabs (defaulting to Windows on Windows UA, Linux on Linux UA), explicit `2FC6 F06A 02` (`MI_02`, `HidUsb` → `WinUSB`) Zadig instructions, prominent warning never to touch `MI_00` (`CTUAC2`) or composite parent, Device Manager revert instructions, and copyable Linux `99-dawn-pro.rules` + `udevadm` commands.
  - `App`: Accepts optional testing props (`usbOverride`, `createTransport`, `delayMs`) while defaulting to live `navigator.usb` and `WebUsbTransport`. Composes responsive dark DAC layout with clean disconnected state CTA, contextual error banner, and Setup Help modal.

- [ ] **Step 4: Run full test suite, typecheck, and production PWA build**
  - Run: `npx vitest run && npx tsc --noEmit && npm run build`
  - Expected: All test files PASS, zero TypeScript errors, production `dist/` includes `index.html`, bundled assets, `manifest.webmanifest`, `sw.js`, and PWA icons.

- [ ] **Step 5: Commit**
  - Run: `git add src/ public/ index.html vite.config.ts package.json && git commit -m "feat(app): complete DawnPro Web UI, presets panel, and setup guide"`
