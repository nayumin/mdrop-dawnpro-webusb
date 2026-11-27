# DawnPro Web

A static, installable WebUSB PWA for controlling the **Moondrop Dawn Pro** (`0x2FC6:0xF06A`) DAC/AMP directly from your browser — inspired by [shaypower/DawnPro-GUI](https://github.com/shaypower/DawnPro-GUI).

## Features

- **Hardware Volume (`0–60`):** Tactile rotary gauge, slider, step buttons, and keyboard control.
- **Gain:** Switch between `Low` and `High` (automatically syncs volume after switching).
- **DAC Filters:** All 5 Cirrus Logic CS43131 modes (`Fast/Slow Roll-Off`, `Low Latency / Phase Compensated`, `Non-Oversampling`).
- **LED Control:** `On`, `Temporarily Off`, or `Off`.
- **Named Presets & JSON Import/Export:** Save, rename, delete, and apply presets stored in `localStorage`, with validated JSON export/import (never writes to hardware on import).
- **Installable PWA:** Works offline and deploys cleanly to static hosting (GitHub Pages, Vercel, Cloudflare Pages).

## Browser & OS Setup

Requires a Chromium browser (**Chrome**, **Edge**, or **Brave**) over `https://` or `http://localhost` (Firefox and Safari do not support WebUSB).

### Windows

**Option A — Automated PowerShell Script (Prebuilt `libwdi`, no Zadig or compiler):**

Run from PowerShell inside this repo (auto-elevates via UAC and verifies `tools/dawnpro-winusb/dawnpro-winusb.exe` against `tools/dawnpro-winusb/SHA256SUMS.txt`):

```powershell
powershell -ExecutionPolicy Bypass -File .\tools\dawnpro-winusb\setup.ps1
```

Useful flags: `-Check` (inspect `MI_02` without Administrator rights) and `-Revert` (restore stock `HidUsb`). To rebuild `dawnpro-winusb.exe` from source (requires MinGW-w64 `gcc`, e.g. MSYS2), run `.\tools\dawnpro-winusb\build.ps1 -Rebuild`.

The prebuilt `dawnpro-winusb.exe` statically links [pbatard/libwdi](https://github.com/pbatard/libwdi) v1.5.1 (GNU LGPLv3; see `tools/dawnpro-winusb/LICENSE.libwdi-LGPLv3.txt` and `tools/dawnpro-winusb/LICENSE.libwdi-GPLv3.txt`).

**Option B — Manual via Zadig (portable `.exe`, no build tools):**

1. Open [Zadig](https://zadig.akeo.ie/) → **Options → List All Devices** (keep *Ignore Hubs or Composite Parents* checked).
2. Select **Interface 2** (`MI_02`, USB ID **`2FC6 F06A 02`**, current driver **`HidUsb`**).
3. Replace the driver with **`WinUSB`**.

> **Warning:** Target **only `MI_02`**. Do **not** replace `MI_00` (`CTUAC2`) or the composite parent (`usbccgp`), or Windows audio playback will break. Audio and the physical `+`/`-` dongle buttons stay functional when only `MI_02` uses `WinUSB`.

**One-Line Revert (Administrator PowerShell, built-in tools only):**

```powershell
Get-PnpDevice -PresentOnly | Where-Object { $_.InstanceId -like 'USB\VID_2FC6&PID_F06A&MI_02\*' } | ForEach-Object { pnputil /remove-device $_.InstanceId }; pnputil /scan-devices
```

Or uninstall Interface 2 under *Universal Serial Bus devices* in Device Manager and replug to restore `HidUsb`.

### Linux (`udev` Rule)

```sh
echo 'SUBSYSTEM=="usb", ATTRS{idVendor}=="2fc6", MODE="0666"' | sudo tee /etc/udev/rules.d/99-dawn-pro.rules
sudo udevadm control --reload-rules && sudo udevadm trigger
```

## Development

```sh
npm install
npm run dev      # Start local dev server
npm test         # Run Vitest unit & integration tests
npm run build    # Typecheck (tsc --noEmit) + production PWA build to dist/
npm run preview  # Preview production dist/ locally
```

`vite.config.ts` defaults `base` to `'./'` for relative static hosting; set `VITE_BASE_PATH=/your-subpath/` if deploying to a custom subpath.
