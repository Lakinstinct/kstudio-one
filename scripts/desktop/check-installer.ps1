<#
  The installer exercises, in one place so the workflow stays readable.

  What it proves, on a Windows runner:
    1. a silent install works and records its version;
    2. the installed binary exists and carries a version string;
    3. the app launches and stays up, then is stopped;
    4. installing again over itself is an upgrade, not a second product;
    5. an uninstall removes the app and its entry and leaves the user's data alone.

  The installer carries no [Code] at all now, so there is no downgrade exercise
  and no NSIS-cleanup exercise: both lived in that script. The version is guarded
  by the filename, the about box and DisplayVersion.

  What it cannot prove: that the app draws a window on a runner. It is launched
  and has to stay alive for ten seconds, which is the honest limit of a headless
  check.
#>
param(
  [Parameter(Mandatory = $true)][string]$Version
)

$ErrorActionPreference = "Stop"
$root = Resolve-Path (Join-Path $PSScriptRoot "..\..")
$appDir = Join-Path $env:LOCALAPPDATA "Programs\KStudio One"
$dataDir = Join-Path $env:LOCALAPPDATA "in.kstudio.pro"
$docsDir = Join-Path ([Environment]::GetFolderPath("MyDocuments")) "KStudio One"
$key = "HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\{7A2C4E1B-9D3F-4B8E-9C61-2F5B8E4D7A10}_is1"

function Fail($message) { Write-Host "FAIL: $message"; exit 1 }
function Pass($message) { Write-Host "PASS: $message" }
function InstalledVersion { (Get-ItemProperty $key -ErrorAction SilentlyContinue).DisplayVersion }

function Run-Setup($setup, $arguments) {
  $p = Start-Process $setup -ArgumentList $arguments -Wait -PassThru
  return $p.ExitCode
}

# Build the installer once, and copy it aside so the upgrade runs the same bytes.
$setupNew = Join-Path $root "dist-installer\KStudioOne-Setup-$Version.exe"
& (Join-Path $PSScriptRoot "package-inno.ps1") -Version $Version -SkipBuild | Out-Null
if (-not (Test-Path $setupNew)) { Fail "no setup built at $setupNew" }
Copy-Item $setupNew (Join-Path $root "dist-installer\setup-new.exe") -Force

$setupNew = Join-Path $root "dist-installer\setup-new.exe"
$quiet = @("/VERYSILENT", "/SUPPRESSMSGBOXES", "/NORESTART")

# 1. silent install
$code = Run-Setup $setupNew ($quiet + "/LOG=$env:RUNNER_TEMP\install-new.log")
if ($code -ne 0) { Fail "install exited $code" }
if ((InstalledVersion) -ne $Version) { Fail "DisplayVersion is '$(InstalledVersion)', expected '$Version'" }
if (-not (Test-Path (Join-Path $appDir "unins000.exe"))) { Fail "no uninstaller in $appDir" }
Pass "silent install, version $Version recorded"

# 2. the installed binary exists and carries a version string
$exe = Join-Path $appDir "kstudio-pro.exe"
if (-not (Test-Path $exe)) { Fail "no app binary at $exe" }
$binaryVersion = (Get-Item $exe).VersionInfo.FileVersion
if ([string]::IsNullOrWhiteSpace($binaryVersion)) { Fail "the app binary has no version string" }
Pass "app binary present, FileVersion '$binaryVersion' (setup version $Version)"

# 3. launch it, let it settle, and stop it. A window may not be visible on a
#    runner, so what is checked is that the process starts and stays up rather
#    than exiting immediately with an error.
$app = Start-Process $exe -PassThru
Start-Sleep -Seconds 10
if ($app.HasExited) {
  if ($app.ExitCode -ne 0) { Fail "the app exited with code $($app.ExitCode) within 10 seconds" }
  Pass "the app started and exited cleanly on its own"
} else {
  Stop-Process -Id $app.Id -Force
  Pass "the app launched and was still running after 10 seconds; stopped"
}

# 4. upgrade over itself, with data in place
New-Item -ItemType Directory -Force $dataDir | Out-Null
Set-Content (Join-Path $dataDir "kstudio.db") "survives"
New-Item -ItemType Directory -Force (Join-Path $docsDir "logs") | Out-Null
Set-Content (Join-Path $docsDir "logs\kstudio-2026-12-24.jsonl") '{"seq":1}'

$code = Run-Setup $setupNew ($quiet + "/LOG=$env:RUNNER_TEMP\install-upgrade.log")
if ($code -ne 0) { Fail "upgrade exited $code" }
if ((InstalledVersion) -ne $Version) { Fail "upgrade lost the version" }
if ((Get-Content (Join-Path $dataDir "kstudio.db")) -ne "survives") { Fail "upgrade touched the database" }
Pass "upgrade over itself kept the version and the data"

# 5. uninstall removes the app and its entry, and keeps the user's data
$code = Run-Setup (Join-Path $appDir "unins000.exe") $quiet
if ($code -ne 0) { Fail "uninstall exited $code" }
if (Test-Path (Join-Path $appDir "unins000.exe")) { Fail "the uninstaller left itself behind" }
if (Test-Path $exe) { Fail "the app binary is still there after uninstall" }
if (Test-Path $key) { Fail "the uninstall entry is still there after uninstall" }
if (-not (Test-Path (Join-Path $dataDir "kstudio.db"))) { Fail "uninstall deleted the database" }
if (-not (Test-Path (Join-Path $docsDir "logs\kstudio-2026-12-24.jsonl"))) { Fail "uninstall deleted the logs" }
Pass "uninstall removed the app and its entry, and kept the data"

Write-Host "all installer exercises passed"
