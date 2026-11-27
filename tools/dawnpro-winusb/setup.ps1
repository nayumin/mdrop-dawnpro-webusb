[CmdletBinding()]
param(
    [switch]$Check,
    [switch]$Revert,
    [switch]$Force,
    [switch]$SkipHashCheck,
    [switch]$NoPause,
    [string]$ExeUrl,
    [Parameter(DontShow = $true)]
    [switch]$ElevatedChild
)

$ErrorActionPreference = 'Stop'

if ($Check -and $Revert) {
    throw 'Cannot combine -Check and -Revert.'
}

$ScriptPath = $MyInvocation.MyCommand.Path
$ToolDir = Split-Path -Parent $ScriptPath
$ExePath = Join-Path $ToolDir 'dawnpro-winusb.exe'
$HashFile = Join-Path $ToolDir 'SHA256SUMS.txt'
$DevicePattern = 'USB\VID_2FC6&PID_F06A&MI_02\*'

function Test-IsAdmin {
    $identity = [Security.Principal.WindowsIdentity]::GetCurrent()
    $principal = New-Object Security.Principal.WindowsPrincipal($identity)
    return $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
}

function Assert-ExeIntegrity {
    if (!(Test-Path $ExePath)) {
        if (-not [string]::IsNullOrWhiteSpace($ExeUrl)) {
            Write-Host "Downloading dawnpro-winusb.exe from $ExeUrl..." -ForegroundColor Cyan
            [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
            Invoke-WebRequest -Uri $ExeUrl -OutFile $ExePath -UseBasicParsing
        } else {
            throw "dawnpro-winusb.exe was not found next to setup.ps1 ($ExePath). Pass -ExeUrl or rebuild from source with .\tools\dawnpro-winusb\build.ps1 -Rebuild."
        }
    }

    if ($SkipHashCheck) {
        return
    }

    if (!(Test-Path $HashFile)) {
        return
    }

    $expectedHash = $null
    foreach ($line in (Get-Content -Path $HashFile)) {
        if ($line -match '^\s*([0-9a-fA-F]{64})\s+\*?dawnpro-winusb\.exe\s*$') {
            $expectedHash = $Matches[1].ToLowerInvariant()
            break
        }
    }

    if (-not $expectedHash) {
        throw "SHA256SUMS.txt exists ($HashFile) but does not contain a valid SHA-256 entry for dawnpro-winusb.exe."
    }

    $actualHash = (Get-FileHash -Path $ExePath -Algorithm SHA256).Hash.ToLowerInvariant()
    if ($actualHash -ne $expectedHash) {
        throw "SHA-256 mismatch for dawnpro-winusb.exe.`nExpected: $expectedHash`nActual:   $actualHash`nRe-download the release files or pass -SkipHashCheck if running a custom rebuild."
    }
}

function Invoke-ElevatedSelf {
    $quotedScript = '"' + $ScriptPath.Replace('"', '\"') + '"'
    $argList = @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', $quotedScript, '-ElevatedChild')
    if ($Revert) { $argList += '-Revert' }
    if ($Force) { $argList += '-Force' }
    if ($SkipHashCheck) { $argList += '-SkipHashCheck' }
    if ($NoPause) { $argList += '-NoPause' }
    if (-not [string]::IsNullOrWhiteSpace($ExeUrl)) {
        $quotedUrl = '"' + $ExeUrl.Replace('"', '\"') + '"'
        $argList += '-ExeUrl', $quotedUrl
    }

    Write-Host 'Requesting Administrator permission via UAC...' -ForegroundColor Cyan
    try {
        $proc = Start-Process -FilePath 'powershell.exe' -Verb RunAs -ArgumentList $argList -Wait -PassThru
        exit $proc.ExitCode
    } catch [System.ComponentModel.Win32Exception] {
        Write-Host 'Administrator elevation was cancelled or failed.' -ForegroundColor Yellow
        exit 1
    } catch [System.InvalidOperationException] {
        Write-Host 'Administrator elevation was cancelled or failed.' -ForegroundColor Yellow
        exit 1
    }
}

if ($Check) {
    Assert-ExeIntegrity
    & $ExePath --check
    exit $LASTEXITCODE
}

if (-not $Revert) {
    # Validate local binary and SHA-256 before spawning UAC prompt
    Assert-ExeIntegrity
}

if (!(Test-IsAdmin)) {
    Invoke-ElevatedSelf
}

$exitCode = 0
try {
    if ($Revert) {
        $devices = @(Get-PnpDevice -PresentOnly -ErrorAction SilentlyContinue | Where-Object { $_.InstanceId -like $DevicePattern })
        if ($devices.Count -eq 0) {
            Write-Host 'Moondrop Dawn Pro MI_02 is not currently connected. Plug in the device and retry.' -ForegroundColor Yellow
            $exitCode = 1
        } else {
            foreach ($dev in $devices) {
                Write-Host "Removing MI_02 device instance: $($dev.InstanceId)..." -ForegroundColor Cyan
                & pnputil.exe /remove-device $dev.InstanceId
                if ($LASTEXITCODE -ne 0) {
                    throw "pnputil /remove-device failed with exit code $LASTEXITCODE"
                }
            }

            Write-Host 'Rescanning PnP devices to restore stock HidUsb driver...' -ForegroundColor Cyan
            & pnputil.exe /scan-devices
            if ($LASTEXITCODE -ne 0) {
                throw "pnputil /scan-devices failed with exit code $LASTEXITCODE"
            }

            if (Test-Path $ExePath) {
                if (-not $SkipHashCheck) {
                    Assert-ExeIntegrity
                }
                & $ExePath --check
            } else {
                Get-PnpDevice -PresentOnly -ErrorAction SilentlyContinue |
                    Where-Object { $_.InstanceId -like $DevicePattern } |
                    Format-Table Status, Class, FriendlyName, InstanceId -AutoSize
            }
            Write-Host 'Stock Windows driver restored for MI_02.' -ForegroundColor Green
        }
    } else {
        Assert-ExeIntegrity
        $cliArgs = @()
        if ($Force) { $cliArgs += '--force' }
        & $ExePath @cliArgs
        $exitCode = $LASTEXITCODE
        if ($exitCode -eq 0) {
            Write-Host 'Moondrop Dawn Pro MI_02 is configured with WinUSB for WebUSB. Audio playback (MI_00) and physical buttons remain untouched.' -ForegroundColor Green
        }
    }
} catch {
    Write-Host "Error: $_" -ForegroundColor Red
    $exitCode = 1
} finally {
    if ($ElevatedChild -and -not $NoPause) {
        Write-Host ''
        Read-Host 'Press Enter to close' | Out-Null
    }
}

exit $exitCode
