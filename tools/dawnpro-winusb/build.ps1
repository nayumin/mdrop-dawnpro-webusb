[CmdletBinding()]
param(
    [switch]$Run,
    [switch]$Check,
    [switch]$Revert,
    [switch]$Force,
    [switch]$Rebuild
)

$ErrorActionPreference = 'Stop'

$LibwdiVersion = '1.5.1'
$ToolDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$BuildDir = Join-Path $ToolDir '.build'
$Tarball = Join-Path $BuildDir "libwdi-$LibwdiVersion.tar.gz"
$SrcRoot = Join-Path $BuildDir "libwdi-$LibwdiVersion"
$LibwdiDir = Join-Path $SrcRoot 'libwdi'
$OutExe = Join-Path $ToolDir 'dawnpro-winusb.exe'
$HashFile = Join-Path $ToolDir 'SHA256SUMS.txt'
$SourceC = Join-Path $ToolDir 'dawnpro_winusb.c'

function Find-Gcc {
    $cmd = Get-Command gcc.exe -ErrorAction SilentlyContinue
    if ($cmd) { return $cmd.Source }
    $candidates = @(
        'D:\msys2\ucrt64\bin\gcc.exe',
        'C:\msys64\ucrt64\bin\gcc.exe',
        'D:\msys2\mingw64\bin\gcc.exe',
        'C:\msys64\mingw64\bin\gcc.exe'
    )
    foreach ($candidate in $candidates) {
        if (Test-Path $candidate) { return $candidate }
    }
    throw 'MinGW-w64 gcc.exe was not found. Install MSYS2 (ucrt64/mingw64 gcc) or use Zadig for MI_02.'
}

$Gcc = Find-Gcc
$GccDir = Split-Path -Parent $Gcc
if (-not ($env:PATH -split ';' | Where-Object { $_ -eq $GccDir })) {
    $env:PATH = "$GccDir;$env:PATH"
}

if ($Rebuild -or !(Test-Path $OutExe) -or ((Get-Item $SourceC).LastWriteTimeUtc -gt (Get-Item $OutExe).LastWriteTimeUtc)) {
    New-Item -ItemType Directory -Path $BuildDir -Force | Out-Null

    if (!(Test-Path $LibwdiDir)) {
        if (!(Test-Path $Tarball)) {
            $url = "https://github.com/pbatard/libwdi/archive/refs/tags/v$LibwdiVersion.tar.gz"
            Write-Host "Downloading libwdi v$LibwdiVersion..." -ForegroundColor Cyan
            Invoke-WebRequest -Uri $url -OutFile $Tarball -UseBasicParsing
        }
        Write-Host "Extracting libwdi v$LibwdiVersion..." -ForegroundColor Cyan
        & tar.exe -xzf $Tarball -C $BuildDir
        if ($LASTEXITCODE -ne 0) { throw "tar.exe failed with exit code $LASTEXITCODE" }
    }

    $UserDir = Join-Path $BuildDir 'user_dir'
    New-Item -ItemType Directory -Path $UserDir -Force | Out-Null
    Set-Content -Path (Join-Path $UserDir 'dawnpro-winusb.txt') -Value 'DawnPro Web WinUSB CLI package' -Encoding ASCII
    $EscapedUserDir = $UserDir.Replace('\', '\\')

    $ConfigH = @"
#pragma once
#define OPT_M64 1
#define USER_DIR "$EscapedUserDir"
#define WDF_VER 1011
#define DEFAULT_DIR "usb_driver"
#define INCLUDE_DEBUG_LOGGING 1
#define PACKAGE_VERSION "$LibwdiVersion"
#define HAVE_STDINT_H 1
#define HAVE_INTTYPES_H 1
#define HAVE_MEMORY_H 1
#define HAVE_STRING_H 1
#define HAVE_STRINGS_H 1
#define HAVE_SYS_STAT_H 1
#define HAVE_SYS_TYPES_H 1
#define STDC_HEADERS 1
"@
    Set-Content -Path (Join-Path $SrcRoot 'config.h') -Value $ConfigH -Encoding ASCII

    Push-Location $LibwdiDir
    try {
        Write-Host 'Building libwdi installer_x64.exe...' -ForegroundColor Cyan
        & $Gcc -m64 -D_WIN64 -O2 -s -I.. -I. installer.c -o installer_x64.exe -static -lsetupapi -lnewdev -lole32
        if ($LASTEXITCODE -ne 0) { throw "Failed building installer_x64.exe ($LASTEXITCODE)" }

        Write-Host 'Building libwdi embedder.exe...' -ForegroundColor Cyan
        & $Gcc -O2 -I.. -I. embedder.c -o embedder.exe
        if ($LASTEXITCODE -ne 0) { throw "Failed building embedder.exe ($LASTEXITCODE)" }

        Write-Host 'Generating embedded.h...' -ForegroundColor Cyan
        & .\embedder.exe embedded.h
        if ($LASTEXITCODE -ne 0) { throw "embedder.exe failed ($LASTEXITCODE)" }

        Write-Host 'Building dawnpro-winusb.exe...' -ForegroundColor Cyan
        & $Gcc -m64 -D_WIN64 -O2 -s -I.. -I. `
            logging.c tokenizer.c vid_data.c pki.c libwdi_dlg.c libwdi.c `
            $SourceC -o $OutExe `
            -static -lsetupapi -lole32 -lntdll -luser32 -ladvapi32 -lshell32 -lcomctl32 -lgdi32
        if ($LASTEXITCODE -ne 0) { throw "Failed building dawnpro-winusb.exe ($LASTEXITCODE)" }
    } finally {
        Pop-Location
    }

    $hash = (Get-FileHash -Path $OutExe -Algorithm SHA256).Hash.ToLowerInvariant()
    Set-Content -Path $HashFile -Value "$hash  dawnpro-winusb.exe" -Encoding ASCII
    Write-Host "Built: $OutExe ($hash)" -ForegroundColor Green
}

if ($Check) {
    & $OutExe --check
    exit $LASTEXITCODE
}

if ($Revert) {
    & $OutExe --revert
    exit $LASTEXITCODE
}

if ($Run) {
    $argsList = @()
    if ($Force) { $argsList += '--force' }
    & $OutExe @argsList
    exit $LASTEXITCODE
}
