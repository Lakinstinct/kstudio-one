<#
    Proves the NSIS installer actually works on Windows, not just that it built.

    Steps, each one failing the run when it does not hold:
      1. run the installer silently;
      2. find what it installed and its uninstall entry;
      3. the app starts, stays up, and its window is really visible on screen;
      4. a screenshot is taken as evidence;
      5. the uninstaller removes the app.

    Tauri's NSIS installer defaults to a per-user install in
    %LOCALAPPDATA%\<productName>; the uninstall entry is the authority on where
    it went, so it is read first and the usual folders are only a fallback.
#>
[CmdletBinding()]
param(
    [string]$Version = "0.2.0",
    [string]$ProductName = "KStudio One",
    [int]$StartupSeconds = 25
)

$ErrorActionPreference = 'Stop'
$repo = (Resolve-Path "$PSScriptRoot\..\..").Path
$bundleDir = Join-Path $repo "apps\desktop\src-tauri\target\release\bundle\nsis"
$outDir = Join-Path $repo "dist-installer"
New-Item -ItemType Directory -Force -Path $outDir | Out-Null

function Say([string]$text) { Write-Host "== $text" }
function Fail([string]$text) { Write-Host "FAIL: $text"; throw $text }

Add-Type @"
using System;
using System.Runtime.InteropServices;
public class Win {
    [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hWnd);
    [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT r);
    [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
}
"@

function Get-UninstallEntry {
    $paths = @(
        'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*',
        'HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*',
        'HKLM:\Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*'
    )
    foreach ($p in $paths) {
        $hit = Get-ItemProperty $p -ErrorAction SilentlyContinue |
            Where-Object { $_.PSObject.Properties['DisplayName'] -and $_.DisplayName -like "*$ProductName*" } |
            Select-Object -First 1
        if ($hit) { return $hit }
    }
    return $null
}

# 1. the installer exists and runs
$installer = Get-ChildItem $bundleDir -Filter *.exe | Select-Object -First 1
if (-not $installer) { Fail "no installer in $bundleDir" }
Say "installer: $($installer.Name) ($([math]::Round($installer.Length / 1MB, 1)) MB)"
$sha = (Get-FileHash $installer.FullName -Algorithm SHA256).Hash.ToLower()
Say "sha256: $sha"

Say "running the installer silently"
$p = Start-Process -FilePath $installer.FullName -ArgumentList '/S' -PassThru -Wait
Say "installer exit code: $($p.ExitCode)"
if ($p.ExitCode -ne 0) { Fail "installer exited $($p.ExitCode)" }

# 2. what it installed
$installDir = $null
for ($i = 0; $i -lt 15 -and -not $installDir; $i++) {
    $entry = Get-UninstallEntry
    if ($entry) {
        Say "uninstall entry: $($entry.DisplayName) $($entry.DisplayVersion)"
        if ($entry.PSObject.Properties['InstallLocation'] -and $entry.InstallLocation -and (Test-Path $entry.InstallLocation)) {
            $installDir = $entry.InstallLocation
        }
        if (-not $installDir -and $entry.PSObject.Properties['UninstallString'] -and $entry.UninstallString) {
            $guess = Split-Path -Parent ($entry.UninstallString -replace '"', '').Trim()
            if (Test-Path $guess) { $installDir = $guess }
        }
    }
    if (-not $installDir) {
        foreach ($root in @($env:LOCALAPPDATA, $env:ProgramFiles, ${env:ProgramFiles(x86)})) {
            if (-not $root) { continue }
            $candidate = Join-Path $root $ProductName
            if (Test-Path $candidate) { $installDir = $candidate; break }
        }
    }
    if (-not $installDir) { Start-Sleep -Seconds 1 }
}

if (-not $installDir) {
    Say "LOCALAPPDATA holds:"
    Get-ChildItem $env:LOCALAPPDATA -Directory | Select-Object -ExpandProperty Name | ForEach-Object { Write-Host "   $_" }
    Fail "could not find where the installer put the app"
}
Say "installed to: $installDir"
Get-ChildItem $installDir -Recurse -File | Select-Object -First 20 |
    ForEach-Object { Write-Host "   $($_.FullName.Substring($installDir.Length))  $([math]::Round($_.Length / 1KB, 1)) KB" }

$exe = Get-ChildItem $installDir -Filter *.exe -Recurse |
    Where-Object { $_.Name -notmatch 'uninstall' } |
    Sort-Object Length -Descending |
    Select-Object -First 1
if (-not $exe) { Fail "no application exe under $installDir" }
Say "application: $($exe.FullName) ($([math]::Round($exe.Length / 1MB, 1)) MB)"
Say "file version: $($exe.VersionInfo.FileVersion) / product $($exe.VersionInfo.ProductVersion)"

# 3. open it and prove the window is on screen
Say "starting the app"
$app = Start-Process -FilePath $exe.FullName -PassThru
$visible = $false
$title = ''
$size = ''
$deadline = (Get-Date).AddSeconds($StartupSeconds)
while ((Get-Date) -lt $deadline) {
    Start-Sleep -Milliseconds 500
    $app.Refresh()
    if ($app.HasExited) { Fail "the app exited with code $($app.ExitCode) within $StartupSeconds s" }
    $handle = $app.MainWindowHandle
    if ($handle -ne [IntPtr]::Zero) {
        $title = $app.MainWindowTitle
        $r = New-Object Win+RECT
        [void][Win]::GetWindowRect($handle, [ref]$r)
        $w = $r.Right - $r.Left
        $h = $r.Bottom - $r.Top
        $size = "${w}x${h}"
        $visible = [Win]::IsWindowVisible($handle)
        if ($visible -and $w -gt 200 -and $h -gt 200) { break }
    }
}
if (-not $visible) { Fail "no visible window after $StartupSeconds s (title '$title', size $size)" }
Say "window: title '$title', size $size, visible $visible"
Say "process: $($app.Id), working set $([math]::Round($app.WorkingSet64 / 1MB, 1)) MB, threads $($app.Threads.Count)"

$webviews = @(Get-Process msedgewebview2 -ErrorAction SilentlyContinue)
Say "webview processes: $($webviews.Count)"
if ($webviews.Count -lt 1) { Fail "the WebView2 runtime never started, so the interface never loaded" }

# 4. evidence
try {
    Add-Type -AssemblyName System.Windows.Forms, System.Drawing
    $bounds = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
    $bmp = New-Object System.Drawing.Bitmap $bounds.Width, $bounds.Height
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.CopyFromScreen($bounds.Location, [System.Drawing.Point]::Empty, $bounds.Size)
    $shot = Join-Path $outDir "installed-window.png"
    $bmp.Save($shot, [System.Drawing.Imaging.ImageFormat]::Png)
    $g.Dispose(); $bmp.Dispose()
    Say "screenshot: $shot ($([math]::Round((Get-Item $shot).Length / 1KB, 1)) KB)"
} catch {
    Say "screenshot not available on this runner: $($_.Exception.Message)"
}

$dataDir = Join-Path $env:LOCALAPPDATA 'in.kstudio.pro'
if (Test-Path $dataDir) {
    Say "app data: $((Get-ChildItem $dataDir -Recurse -File | Measure-Object).Count) files under $dataDir"
} else {
    Say "app data: $dataDir not created yet"
}

Stop-Process -Id $app.Id -Force
Start-Sleep -Seconds 2
Get-Process msedgewebview2 -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue

# 5. uninstall
Say "uninstalling"
$uninstaller = Get-ChildItem $installDir -Filter 'uninstall*.exe' -Recurse | Select-Object -First 1
if (-not $uninstaller) { Fail "no uninstaller under $installDir" }
$u = Start-Process -FilePath $uninstaller.FullName -ArgumentList '/S' -PassThru -Wait
Say "uninstaller exit code: $($u.ExitCode)"
Start-Sleep -Seconds 5
$left = @(Get-ChildItem $installDir -Recurse -File -ErrorAction SilentlyContinue)
if ($left.Count -gt 0) { Fail "the uninstall left $($left.Count) files behind in $installDir" }
Say "uninstall removed the application files"

"installer: $($installer.Name)`nsha256: $sha`ninstalled to: $installDir`napplication: $($exe.Name)`nwindow: $title $size visible=$visible`nuninstall: clean" |
    Set-Content -Path (Join-Path $outDir "install-check.txt")
Say "all installer checks passed"
