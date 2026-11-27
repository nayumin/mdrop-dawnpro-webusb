[CmdletBinding()]
param(
    [switch]$Check,
    [switch]$Revert,
    [switch]$Force,
    [switch]$SkipHashCheck,
    [switch]$NoPause,
    [string]$BaseUrl = 'https://mdrop.nayu.moe',
    [string]$ExeUrl,
    [Parameter(DontShow = $true)]
    [switch]$ElevatedChild
)

$ErrorActionPreference = 'Stop'

if ($Check -and $Revert) {
    throw 'Cannot combine -Check and -Revert.'
}

if ([string]::IsNullOrWhiteSpace($BaseUrl)) {
    throw 'BaseUrl cannot be empty.'
}

$NormalizedBaseUrl = $BaseUrl.TrimEnd('/')
$ScriptUrl = "$NormalizedBaseUrl/setup.ps1"
$HashUrl = "$NormalizedBaseUrl/SHA256SUMS.txt"
$EffectiveExeUrl = if (-not [string]::IsNullOrWhiteSpace($ExeUrl)) { $ExeUrl } else { "$NormalizedBaseUrl/dawnpro-winusb.exe" }

$ScriptPath = $MyInvocation.MyCommand.Path
$IsRemoteRun = [string]::IsNullOrWhiteSpace($ScriptPath)
if ($IsRemoteRun) {
    $ToolDir = Join-Path $env:TEMP 'dawnpro-winusb'
    New-Item -ItemType Directory -Path $ToolDir -Force | Out-Null
    $ScriptPath = Join-Path $ToolDir 'setup.ps1'
} else {
    $ToolDir = Split-Path -Parent $ScriptPath
}

$ExePath = Join-Path $ToolDir 'dawnpro-winusb.exe'
$HashFile = Join-Path $ToolDir 'SHA256SUMS.txt'
$DevicePattern = 'USB\VID_2FC6&PID_F06A&MI_02\*'

function Test-IsAdmin {
    $identity = [Security.Principal.WindowsIdentity]::GetCurrent()
    $principal = New-Object Security.Principal.WindowsPrincipal($identity)
    return $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
}

function Invoke-DownloadFile {
    param(
        [Parameter(Mandatory = $true)][string]$Uri,
        [Parameter(Mandatory = $true)][string]$OutFile
    )
    [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
    Invoke-WebRequest -Uri $Uri -OutFile $OutFile -UseBasicParsing
}

function Get-ExpectedExeHash {
    if (!(Test-Path $HashFile)) {
        return $null
    }

    foreach ($line in (Get-Content -Path $HashFile)) {
        if ($line -match '^\s*([0-9a-fA-F]{64})\s+\*?dawnpro-winusb\.exe\s*$') {
            return $Matches[1].ToLowerInvariant()
        }
    }

    throw "SHA256SUMS.txt exists ($HashFile) but does not contain a valid SHA-256 entry for dawnpro-winusb.exe."
}

function Assert-ExeIntegrity {
    $expectedHash = $null

    if ($IsRemoteRun) {
        if (-not $SkipHashCheck) {
            Write-Host "Fetching checksum from $HashUrl..." -ForegroundColor Cyan
            Invoke-DownloadFile -Uri $HashUrl -OutFile $HashFile
            $expectedHash = Get-ExpectedExeHash
        }

        $needDownload = !(Test-Path $ExePath)
        if (-not $needDownload -and -not $SkipHashCheck -and $expectedHash) {
            $cachedHash = (Get-FileHash -Path $ExePath -Algorithm SHA256).Hash.ToLowerInvariant()
            if ($cachedHash -ne $expectedHash) {
                $needDownload = $true
            }
        }

        if ($needDownload) {
            Write-Host "Downloading dawnpro-winusb.exe from $EffectiveExeUrl..." -ForegroundColor Cyan
            Invoke-DownloadFile -Uri $EffectiveExeUrl -OutFile $ExePath
        }
    } else {
        if (!(Test-Path $ExePath)) {
            if (-not $SkipHashCheck -and !(Test-Path $HashFile)) {
                Write-Host "Fetching checksum from $HashUrl..." -ForegroundColor Cyan
                Invoke-DownloadFile -Uri $HashUrl -OutFile $HashFile
            }
            Write-Host "Downloading dawnpro-winusb.exe from $EffectiveExeUrl..." -ForegroundColor Cyan
            Invoke-DownloadFile -Uri $EffectiveExeUrl -OutFile $ExePath
        }
    }

    if ($SkipHashCheck) {
        return
    }

    if (-not $expectedHash) {
        $expectedHash = Get-ExpectedExeHash
    }
    if (-not $expectedHash) {
        return
    }

    $actualHash = (Get-FileHash -Path $ExePath -Algorithm SHA256).Hash.ToLowerInvariant()
    if ($actualHash -ne $expectedHash) {
        throw "SHA-256 mismatch for dawnpro-winusb.exe.`nExpected: $expectedHash`nActual:   $actualHash`nRe-download the release files or pass -SkipHashCheck if running a custom rebuild."
    }
}

function Invoke-ElevatedSelf {
    if ($IsRemoteRun -or !(Test-Path $ScriptPath)) {
        Write-Host "Saving setup script from $ScriptUrl..." -ForegroundColor Cyan
        Invoke-DownloadFile -Uri $ScriptUrl -OutFile $ScriptPath
    }

    $quotedScript = '"' + $ScriptPath.Replace('"', '\"') + '"'
    $quotedBaseUrl = '"' + $NormalizedBaseUrl.Replace('"', '\"') + '"'
    $argList = @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', $quotedScript, '-ElevatedChild', '-BaseUrl', $quotedBaseUrl)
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

function Get-MI02OemInfNames {
    $infSet = New-Object 'System.Collections.Generic.HashSet[string]' ([System.StringComparer]::OrdinalIgnoreCase)
    $infDir = Join-Path $env:SystemRoot 'INF'

    foreach ($file in (Get-ChildItem -Path (Join-Path $infDir 'oem*.inf') -ErrorAction SilentlyContinue)) {
        $content = Get-Content -Path $file.FullName -Raw -ErrorAction SilentlyContinue
        if ($content -and ($content -match 'VID_2FC6&PID_F06A&MI_02') -and ($content -notmatch 'MI_00|CTUAC2')) {
            [void]$infSet.Add($file.Name)
        }
    }

    foreach ($dev in (Get-PnpDevice -ErrorAction SilentlyContinue | Where-Object { $_.InstanceId -like $DevicePattern })) {
        $infProp = Get-PnpDeviceProperty -InstanceId $dev.InstanceId -KeyName 'DEVPKEY_Device_DriverInfPath' -ErrorAction SilentlyContinue
        $infName = if ($infProp -and $infProp.Data) { [string]$infProp.Data } else { $null }
        if ($infName -and $infName -match '^oem\d+\.inf$') {
            $infFullPath = Join-Path $infDir $infName
            if (Test-Path $infFullPath) {
                $infContent = Get-Content -Path $infFullPath -Raw -ErrorAction SilentlyContinue
                if ($infContent -and ($infContent -match 'MI_00|CTUAC2')) {
                    continue
                }
            }
            [void]$infSet.Add($infName)
        }
    }

    return ($infSet | Sort-Object)
}

function Get-MI02ServiceInfo {
    $present = @(Get-PnpDevice -PresentOnly -ErrorAction SilentlyContinue | Where-Object { $_.InstanceId -like $DevicePattern })
    $result = @()
    foreach ($dev in $present) {
        $svcProp = Get-PnpDeviceProperty -InstanceId $dev.InstanceId -KeyName 'DEVPKEY_Device_Service' -ErrorAction SilentlyContinue
        $infProp = Get-PnpDeviceProperty -InstanceId $dev.InstanceId -KeyName 'DEVPKEY_Device_DriverInfPath' -ErrorAction SilentlyContinue
        $result += [PSCustomObject]@{
            InstanceId = $dev.InstanceId
            Status     = $dev.Status
            Service    = if ($svcProp -and $svcProp.Data) { [string]$svcProp.Data } else { '' }
            InfPath    = if ($infProp -and $infProp.Data) { [string]$infProp.Data } else { '' }
        }
    }
    return $result
}

if ($Check) {
    Assert-ExeIntegrity
    & $ExePath --check
    exit $LASTEXITCODE
}

if (-not $Revert) {
    # Validate or download binary before spawning UAC prompt
    Assert-ExeIntegrity
}

if (!(Test-IsAdmin)) {
    Invoke-ElevatedSelf
}

$exitCode = 0
try {
    if ($Revert) {
        $oemInfs = @(Get-MI02OemInfNames)
        $initialDevices = @(Get-MI02ServiceInfo)

        if ($oemInfs.Count -eq 0 -and $initialDevices.Count -eq 0) {
            Write-Host 'No Dawn Pro MI_02 WinUSB driver package was found in the Driver Store and MI_02 is not currently connected.' -ForegroundColor Yellow
        } elseif ($oemInfs.Count -eq 0 -and $initialDevices.Count -gt 0 -and (@($initialDevices | Where-Object { $_.Service -ine 'HidUsb' })).Count -eq 0) {
            Write-Host 'MI_02 is already using the stock Windows HidUsb driver.' -ForegroundColor Green
        } else {
            $rebootRequired = $false

            foreach ($inf in $oemInfs) {
                Write-Host "Deleting MI_02 WinUSB driver package from Driver Store: $inf..." -ForegroundColor Cyan
                & pnputil.exe /delete-driver $inf /uninstall /force
                if ($LASTEXITCODE -eq 3010) {
                    $rebootRequired = $true
                } elseif ($LASTEXITCODE -ne 0) {
                    throw "pnputil /delete-driver $inf failed with exit code $LASTEXITCODE"
                }
            }

            $remainingDevices = @(Get-PnpDevice -PresentOnly -ErrorAction SilentlyContinue | Where-Object { $_.InstanceId -like $DevicePattern })
            foreach ($dev in $remainingDevices) {
                Write-Host "Removing MI_02 device instance: $($dev.InstanceId)..." -ForegroundColor Cyan
                & pnputil.exe /remove-device $dev.InstanceId
                if ($LASTEXITCODE -eq 3010) {
                    $rebootRequired = $true
                } elseif ($LASTEXITCODE -ne 0) {
                    throw "pnputil /remove-device failed with exit code $LASTEXITCODE"
                }
            }

            if ($initialDevices.Count -gt 0) {
                Write-Host 'Rescanning PnP devices to restore stock HidUsb driver...' -ForegroundColor Cyan
                & pnputil.exe /scan-devices
                if ($LASTEXITCODE -eq 3010) {
                    $rebootRequired = $true
                } elseif ($LASTEXITCODE -ne 0) {
                    throw "pnputil /scan-devices failed with exit code $LASTEXITCODE"
                }

                $afterDevices = @()
                for ($attempt = 0; $attempt -lt 10; $attempt++) {
                    $afterDevices = @(Get-MI02ServiceInfo)
                    if ($afterDevices.Count -gt 0 -and (@($afterDevices | Where-Object { [string]::IsNullOrWhiteSpace($_.Service) })).Count -eq 0) {
                        break
                    }
                    Start-Sleep -Milliseconds 500
                }

                if (Test-Path $ExePath) {
                    if (-not $SkipHashCheck) {
                        Assert-ExeIntegrity
                    }
                    & $ExePath --check
                } else {
                    $afterDevices | Format-Table Status, Service, InfPath, InstanceId -AutoSize
                }

                $nonHid = @($afterDevices | Where-Object { $_.Service -ine 'HidUsb' })
                if ($afterDevices.Count -gt 0 -and $nonHid.Count -eq 0) {
                    Write-Host 'Stock Windows HidUsb driver restored for MI_02.' -ForegroundColor Green
                    if ($rebootRequired) {
                        Write-Host 'Windows requested a reboot to finish driver cleanup; replug or reboot if needed.' -ForegroundColor Yellow
                    }
                } else {
                    $details = ($afterDevices | ForEach-Object { "$($_.InstanceId): Service=$($_.Service), Inf=$($_.InfPath)" }) -join '; '
                    if ([string]::IsNullOrWhiteSpace($details)) {
                        $details = 'MI_02 did not re-enumerate yet after /scan-devices'
                    }
                    Write-Host "Failed to confirm stock HidUsb driver for MI_02 ($details)." -ForegroundColor Red
                    if ($rebootRequired) {
                        Write-Host 'A reboot is required to complete driver removal; unplug/replug Dawn Pro or reboot and re-check.' -ForegroundColor Yellow
                    } else {
                        Write-Host 'Unplug and replug your Dawn Pro, then run setup.ps1 -Check to verify HidUsb.' -ForegroundColor Yellow
                    }
                    $exitCode = 1
                }
            } else {
                Write-Host 'Removed Dawn Pro MI_02 WinUSB driver package(s) from the Windows Driver Store. Next time you plug in your Dawn Pro, Windows will bind the stock HidUsb driver.' -ForegroundColor Green
                if ($rebootRequired) {
                    Write-Host 'Windows requested a reboot to finish driver cleanup; reboot if an old WinUSB driver still binds on replug.' -ForegroundColor Yellow
                }
            }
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
