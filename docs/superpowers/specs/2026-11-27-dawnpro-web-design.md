# DawnPro Web — Design Document

**Date:** 2026-11-27
**Project:** Web-based controller for the Moondrop Dawn Pro (`VID 0x2FC6`, `PID 0xF06A`)
**Reference:** `shaypower/DawnPro-GUI`

---

## 1. Intent & Why

The Moondrop Dawn Pro USB DAC/AMP has no official desktop configuration app — users normally have to plug it into an Android phone for *Moondrop Link* or run a Linux-only Python/GTK desktop tool (`DawnPro-GUI`).

**DawnPro Web** brings `DawnPro-GUI`'s hardware controls into a fast, zero-backend browser app using **WebUSB**, usable on **Windows** (primary) and **Linux** (secondary), hostable as a static site (GitHub Pages / Vercel / Cloudflare Pages), and installable as an offline **PWA**.

Hardware communication was verified via a live throwaway WebUSB spike in Microsoft Edge on Windows against a physical Moondrop Dawn Pro (`2FC6:F06A`): with Windows Interface 2 (`MI_02`) bound to `WinUSB` via Zadig, Edge read live Filter, Gain, LED, and Volume state directly via EP0 vendor control transfers while audio playback (`CTUAC2` on `MI_00`/`MI_01`) and physical hardware volume buttons continued working normally.

---

## 2. Goals, Non-Goals, and Anti-Goals

### Goals
- Control all four Dawn Pro hardware settings directly from Chromium browsers via pure WebUSB:
  - **Internal hardware volume** (`0–60` mapped to the Dawn Pro's 61-step lookup table)
  - **Gain** (`Low`, `High`)
  - **DAC digital filter** (all 5 Cirrus Logic CS43131 modes)
  - **LED status** (`On`, `Temporarily Off`, `Off`)
- Read live hardware state upon connection and via an explicit **Refresh / Sync** control.
- Auto-reconnect to previously authorized devices on launch (via `navigator.usb.getDevices()`) and react cleanly to USB plug/unplug events.
- **Named Presets:** Save, apply, update/rename, and delete named configuration presets in `localStorage`.
- **JSON Import / Export:** Export saved presets to a validated `.json` file and import them cleanly across Windows and Linux machines.
- **Built-in Setup & Troubleshooting Guide:** Contextual OS-specific instructions for Windows (Zadig `MI_02` → `WinUSB`, with explicit warnings not to touch `MI_00` / `CTUAC2` and how to revert) and Linux (`udev` rule), surfaced automatically when a Windows `NetworkError` or unsupported browser is detected.
- **Hardware-inspired dark audio UI:** Tactile, high-contrast DAC aesthetic (anodized dark metal surfaces, crisp typography, subtle LED accent), responsive on desktop and mobile viewports.
- **Static + Installable PWA:** Works offline once loaded, installable as a standalone desktop window, and deployable cleanly to root or subpath static hosts.
- **Protocol test suite:** Automated Vitest tests covering USB packet encoding/decoding, volume table mapping, serialized command queueing, error classification, and JSON preset validation using a mock WebUSB transport (mirroring `DawnPro-GUI`'s `mock_hardware.py`).

### Non-Goals
- Supporting other Moondrop devices (e.g., Dawn Pro 2, FreeDSP, Chu II DSP) or Parametric EQ (the original Dawn Pro `2FC6:F06A` has no onboard PEQ).
- Running a local companion server / native USB bridge (pure WebUSB is already verified on both target OSes).
- WebHID transport (live inspection confirmed `MI_02` exposes only standard Consumer Control `0x000C:0x0001`, not a vendor control protocol).
- Supporting non-WebUSB browsers (Firefox, Safari) — detect missing `navigator.usb` and show a clear notice recommending Chrome, Edge, or Brave.
- Controlling OS-level Windows/Linux system volume or flashing device firmware.

### Anti-Goals
- Instructing or requiring Windows users to replace their audio driver (`MI_00` / `CTUAC2`) or composite parent (`usbccgp`), which would break audio playback.
- Sending unpaced concurrent USB control transfers (e.g., during rapid volume slider dragging), which can stall or desync the DAC.
- Showing opaque raw DOMExceptions (`NetworkError: A transfer error has occurred`) on Windows without explaining the one-time `MI_02` Zadig fix.
- Shipping a cluttered or generic unstyled form instead of a focused, tactile hardware control panel.

---

## 3. Verified Hardware Protocol & Constraints

### Device & Interface Layout
- **Vendor ID:** `0x2FC6` (`12230`)
- **Product ID:** `0xF06A` (`61546`)
- **Interfaces:** `#0` Audio Control (`0x01`), `#1` Audio Streaming (`0x01`), `#2` HID Consumer Control (`0x03`).
- **Critical WebUSB rule:** Do **not** call `device.claimInterface()`. All three interfaces belong to Chromium-protected classes (`0x01`, `0x03`). Vendor control transfers using `recipient: 'other'` succeed on Endpoint 0 directly after `device.open()` (and `device.selectConfiguration(1)` only if `device.configuration === null`).

### Control Transfer Parameters
- **OUT:** `controlTransferOut({ requestType: 'vendor', recipient: 'other', request: 0xA0, value: 0x0000, index: 0x09A0 }, payload)`
- **IN:** `controlTransferIn({ requestType: 'vendor', recipient: 'other', request: 0xA1, value: 0x0000, index: 0x09A0 }, 7)`
- **Pacing & Serialization:** All USB transfers must pass through a single serialized async queue with `100ms` pacing between transfers (matching `DawnPro-GUI`'s `time.sleep(0.1)`), ensuring OUT+IN command pairs never interleave.

### Command Reference (Verified Against `DawnPro-GUI` & Live Hardware)
| Operation | OUT Payload | Follow-up | Response Decoding |
| :--- | :--- | :--- | :--- |
| **Read Settings** | `[0xC0, 0xA5, 0xA3]` | Wait 100ms → IN 7 bytes | `bytes[3]` = Filter (`0..4`), `bytes[4]` = Gain (`0..1`), `bytes[5]` = LED (`0..2`) |
| **Read Volume** | `[0xC0, 0xA5, 0xA2]` | Wait 100ms → IN 7 bytes | `bytes[4]` → lookup index `0..60` in `VOLUME_TABLE` |
| **Set Filter** | `[0xC0, 0xA5, 0x01, value]` | — | `0`: Fast Roll-Off Low Latency, `1`: Fast Roll-Off Phase Compensated, `2`: Slow Roll-Off Low Latency, `3`: Slow Roll-Off Phase Compensated, `4`: Non-Oversampling |
| **Set Gain** | `[0xC0, 0xA5, 0x02, value]` | Wait 100ms → OUT `[0xC0, 0xA5, 0xA2]` → Wait 100ms → IN 7 bytes | `0`: Low, `1`: High (single refresh-and-read sequence; decode `bytes[4]` and update UI volume state if hardware volume changed) |
| **Set Volume** | `[0xC0, 0xA5, 0x04, VOLUME_TABLE[level]]` | Wait 100ms → OUT `[0xC0, 0xA5, 0xA2]` | `level` integer `0..60` (OUT-only volume refresh matching `DawnPro-GUI`; no `IN` transfer required; executed for each coalesced volume write) |
| **Set LED** | `[0xC0, 0xA5, 0x06, value]` | — | `0`: On, `1`: Temporarily Off, `2`: Off |

> **Protocol note:** EP0 `IN` (`0xA1`) reads the device's current 7-byte status register on demand rather than draining a blocking FIFO, so `Set Volume`'s OUT-only `0xA2` refresh matches `DawnPro-GUI`'s `set_volume()` + `refresh_volume()` without corrupting subsequent reads.

**`VOLUME_TABLE` (61 entries, index `0` = mute/min `0xFF`, index `60` = max `0x00`):**
```ts
[
  0xFF, 0xC8, 0xB4, 0xAA, 0xA0, 0x96, 0x8C, 0x82, 0x7A, 0x74,
  0x6E, 0x6A, 0x66, 0x62, 0x5E, 0x5A, 0x58, 0x56, 0x54, 0x52,
  0x50, 0x4E, 0x4C, 0x4A, 0x48, 0x46, 0x44, 0x42, 0x40, 0x3E,
  0x3C, 0x3A, 0x38, 0x36, 0x34, 0x32, 0x30, 0x2E, 0x2C, 0x2A,
  0x28, 0x26, 0x24, 0x22, 0x20, 0x1E, 0x1C, 0x1A, 0x18, 0x16,
  0x14, 0x12, 0x10, 0x0E, 0x0C, 0x0A, 0x08, 0x06, 0x04, 0x02,
  0x00
]
```

### Platform & Operational Constraints
- **Secure Context:** WebUSB requires `https://` or `http://localhost` in Chromium browsers.
- **Windows Driver Prerequisite:** One-time Zadig driver replacement of **Interface 2 (`MI_02`, USB ID `2FC6 F06A 02`) ONLY** from `HidUsb` to `WinUSB`. Audio (`MI_00`/`MI_01`, `CTUAC2`) and physical dongle buttons remain functional; reversible by uninstalling Interface 2 in Device Manager and replugging.
- **Linux Prerequisite:** `SUBSYSTEM=="usb", ATTRS{idVendor}=="2fc6", MODE="0666"` in `/etc/udev/rules.d/99-dawn-pro.rules`.
- **External Hardware Button Sync:** Pressing the physical `+`/`-` buttons on the Dawn Pro changes internal volume without sending USB notifications to WebUSB. The app relies on initial read on connect plus an explicit Refresh/Sync action (and optional window-focus refresh when connected).

---

## 4. Approaches Considered

### Transport Selection (Settled via Live Spike)
- **WebHID:** Ruled out — `MI_02` only exposes standard Consumer Control (`0x000C:0x0001`), not vendor setting reports.
- **Local USB Bridge (`libusb` server):** Ruled unnecessary once the Windows spike confirmed pure WebUSB works directly via `MI_02` = `WinUSB`.
- **Pure WebUSB (Selected):** Zero backend, single codebase for Windows and Linux, verified on live hardware.

### Frontend & Build Approaches
1. **Vite + React + TypeScript + Tailwind CSS + `vite-plugin-pwa` + Vitest *(Selected)***
   - Clean separation between a framework-free `DawnProClient` WebUSB module and reactive UI components, strict TypeScript typing on USB payloads and JSON import schemas, automatic PWA manifest & offline service worker generation, and fast Vitest unit tests.
   - *Trade-off:* Standard Node/Vite build step and slightly larger bundle (~50–60 KB gzipped), well worth it for maintainability, debounced/coalesced hardware state handling, and reliable PWA caching.
2. **Vite + Vanilla TypeScript + Custom CSS + `vite-plugin-pwa` + Vitest**
   - *Trade-off:* Smallest bundle (~10–15 KB gzipped) with no UI library, but significantly more manual DOM synchronization for volume dragging, queued pending states, presets CRUD, and modals.
3. **Zero-build static HTML / ES Modules / CSS**
   - *Trade-off:* Zero build dependencies, but no compile-time TypeScript checks on binary commands, manual service-worker cache invalidation, and clunkier test tooling.

**Why Approach 1 was chosen:** The user selected Approach 1 to get a polished, responsive, hardware-inspired dark DAC interface, reliable offline PWA behavior, and clean TypeScript/Vitest testability without sacrificing static deployment simplicity.

---

## 5. Decided Architecture & Behavior

### Core Layers
1. **Protocol & Transport Layer (`src/protocol/`):**
   - `UsbTransport` interface abstracting `open`, `close`, `controlTransferOut`, `controlTransferIn`, and device metadata so unit tests run identically against `MockDawnProTransport` without physical hardware.
   - `DawnProClient` implementing the serialized 100ms-paced command queue, volume write coalescing (when dragging the volume control, coalesce intermediate values so only the latest requested volume is queued/sent next), and typed error classification (`unsupported_browser`, `no_device_selected`, `windows_driver_required`, `transfer_failed`, `disconnected`).
2. **Presets & Persistence Layer (`src/storage/`):**
   - Stores named presets in `localStorage` under a versioned schema (`version: 1`).
   - Each preset stores `id`, `name`, `filter`, `gain`, `led`, and `volume` (`0–60`).
   - **(Agent call) JSON Export/Import:** JSON Export produces `{ version: 1, exportedAt: string, presets: Preset[] }` (presets only; users save current live settings as a preset first if they want to export them). JSON Import is strictly a validated `localStorage` merge operation: it validates all fields strictly (filter/gain/LED enums, volume integer `0–60`, non-empty preset names), adds valid imported presets with deduplicated IDs/names, never wipes existing presets, treats `presets: []` as a harmless no-op with an info message, and **never** automatically writes to connected hardware on import so volume/gain cannot jump unexpectedly.
3. **Hardware-Inspired Dark DAC UI (`src/components/`):**
   - **Connection & Status Bar:** Shows device name (`MOONDROP Dawn Pro`), live connection/busy badge, **Connect / Disconnect**, **Sync / Refresh**, and **Setup Help** button. Automatically checks `navigator.usb.getDevices()` on load to reconnect a previously authorized dongle and listens to `navigator.usb` `connect`/`disconnect` events.
   - **Volume Control (Hero Section):** Tactile precision hardware volume control (`0–60`) with `-`/`+` step buttons, crisp numeric display, immediate visual feedback during adjustment, and coalesced USB writes.
   - **Gain Control:** Tactile two-state switch (`Low` / `High`), re-reading volume after switching gain.
   - **DAC Filter Selector:** Clear 5-option selector covering all CS43131 filter modes.
   - **LED Control:** 3-state selector (`On`, `Temporarily Off`, `Off`) with a subtle matching visual indicator.
   - **Presets Panel:** Save current hardware state as a named preset, apply any saved preset in one click (sequentially sending filter, gain, LED, and volume through the command queue), rename/delete presets, and trigger JSON Export / Import.
   - **Setup & Troubleshooting Modal / Banner:** Always reachable from the header, and automatically surfaced if a `NetworkError` transfer failure occurs (pointing straight to the Windows Zadig `MI_02` guide) or if `navigator.usb` is unavailable (browser requirement notice). Includes copyable Linux udev commands.
4. **PWA & Static Hosting:**
   - Configured with `vite-plugin-pwa` (`registerType: 'autoUpdate'`), standalone display mode, dark theme/background colors, and icons.
   - Relative/configurable Vite `base` (`./` or `VITE_BASE_PATH`) so `dist/` deploys cleanly to GitHub Pages subpaths, Vercel, Cloudflare Pages, or local static servers.

---

## 6. What's Left to the Builder

- Exact visual design tokens (dark surfaces, metallic/LED accent colors, fonts, spacing, animations) within the hardware-inspired dark DAC aesthetic.
- Exact tactile volume widget implementation (e.g., rotary dial with drag/wheel/keyboard support vs precision segmented fader + step buttons — must support pointer drag, `-`/`+` buttons, and keyboard arrows cleanly on both desktop and touch).
- Exact Tailwind version (v3 or v4) and internal React state/hook structure.
- **(Agent call)** Applying a preset applies all 4 fields (filter, gain, LED, and volume) by default while clearly displaying the preset's volume and gain before clicking; the builder may optionally add a "skip volume" toggle on apply.
- Preset merge behavior on JSON import is specified in Section 5 (merge into `localStorage` with deduplicated IDs/names; exact deduplication naming such as an `(imported)` suffix is left to the builder).
- Whether to include a simple GitHub Actions workflow for GitHub Pages deployment.
- PWA icon artwork (clean minimalist vector/PNG icons matching the dark DAC theme).
- Test file layout and coverage structure (must test protocol bytes, volume table round-trip, queue serialization/coalescing, error classification, and JSON import/export validation).
