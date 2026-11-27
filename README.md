# DawnPro Web

A static, installable WebUSB PWA for controlling the **Moondrop Dawn Pro** (`0x2FC6:0xF06A`) DAC/AMP directly from your browser — inspired by [shaypower/DawnPro-GUI](https://github.com/shaypower/DawnPro-GUI).

> [!WARNING]
> **Read the source code before using:** Please read and understand how the code at [github.com/nayumin/mdrop-dawnpro-webusb](https://github.com/nayumin/mdrop-dawnpro-webusb) works (including the browser WebUSB control transfers and Windows `MI_02` WinUSB helper scripts) before connecting hardware or running any script. Use at your own risk — this software is provided as-is with no warranty, and the author is not responsible for any hardware, driver, system, or data issues related to using it.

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

Run in PowerShell (auto-elevates via UAC, downloads `dawnpro-winusb.exe` from `https://mdrop.nayu.moe`, and verifies it against `SHA256SUMS.txt`):

```powershell
irm https://mdrop.nayu.moe/setup.ps1 | iex
```

Hosted flag examples (no Admin needed for `-Check`):

```powershell
& ([scriptblock]::Create((irm https://mdrop.nayu.moe/setup.ps1))) -Check
& ([scriptblock]::Create((irm https://mdrop.nayu.moe/setup.ps1))) -Revert
```

The prebuilt `dawnpro-winusb.exe` statically links [pbatard/libwdi](https://github.com/pbatard/libwdi) v1.5.1 (GNU LGPLv3; see `tools/dawnpro-winusb/LICENSE.libwdi-LGPLv3.txt` and `tools/dawnpro-winusb/LICENSE.libwdi-GPLv3.txt`).

**Running from GitHub / Self-Hosting:**

- **From a GitHub clone locally (offline, without fetching from `mdrop.nayu.moe`):**
  ```powershell
  powershell -ExecutionPolicy Bypass -File .\tools\dawnpro-winusb\setup.ps1
  ```
  Supports `-Check` (inspect `MI_02` without Admin) and `-Revert` (restore stock `HidUsb`). To rebuild `dawnpro-winusb.exe` from source (requires MinGW-w64 `gcc`, e.g. MSYS2), run `.\tools\dawnpro-winusb\build.ps1 -Rebuild`.
- **Deploying your own fork (Cloudflare Pages, GitHub Pages, Vercel):**
  1. Update the default `$BaseUrl` in `tools/dawnpro-winusb/setup.ps1` from `https://mdrop.nayu.moe` to your own host URL.
  2. Set `VITE_SETUP_SCRIPT_URL=https://<your-host>/setup.ps1` (and `VITE_BASE_PATH=/<repo>/` if serving under a GitHub Pages subpath) before running `npm run build`.
  3. `npm run build` automatically copies `setup.ps1`, `dawnpro-winusb.exe`, `SHA256SUMS.txt`, and the `libwdi` license files into `dist/` (excluded from PWA precaching).

**Option B — Manual via Zadig (portable `.exe`, no build tools):**

1. Open [Zadig](https://zadig.akeo.ie/) → **Options → List All Devices** (keep *Ignore Hubs or Composite Parents* checked).
2. Select **Interface 2** (`MI_02`, USB ID **`2FC6 F06A 02`**, current driver **`HidUsb`**).
3. Replace the driver with **`WinUSB`**.

> **Warning:** Target **only `MI_02`**. Do **not** replace `MI_00` (`CTUAC2`) or the composite parent (`usbccgp`), or Windows audio playback will break. Audio and the physical `+`/`-` dongle buttons stay functional when only `MI_02` uses `WinUSB`.

**One-Line Revert (Administrator PowerShell, built-in tools only):**

```powershell
Get-ChildItem "$env:SystemRoot\INF\oem*.inf" | Where-Object { ($t = Get-Content $_.FullName -Raw -ErrorAction SilentlyContinue) -match 'VID_2FC6&PID_F06A&MI_02' -and $t -notmatch 'MI_00|CTUAC2' } | ForEach-Object { pnputil /delete-driver $_.Name /uninstall /force }; Get-PnpDevice -PresentOnly -ErrorAction SilentlyContinue | Where-Object { $_.InstanceId -like 'USB\VID_2FC6&PID_F06A&MI_02\*' } | ForEach-Object { pnputil /remove-device $_.InstanceId }; pnputil /scan-devices
```

Or uninstall Interface 2 under *Universal Serial Bus devices* in Device Manager, check **Attempt to remove the driver for this device** (Windows 11) / **Delete the driver software for this device** (Windows 10), and replug to restore `HidUsb` (without removing the driver package, Windows rebinds the cached `WinUSB` driver on replug).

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
