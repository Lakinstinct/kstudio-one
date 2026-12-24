<#
  The installer exercises, in one place so the workflow stays readable.

  What it proves, on a Windows runner:
    1. a silent install works and records its version;
    2. installing again over itself is an upgrade, not a second product;
    3. an older setup refuses to go over a newer one, and /FORCEDOWNGRADE allows it;
    4. a stale NSIS entry is removed, so one machine never carries two uninstallers;
    5. an uninstall removes the app and leaves the user's data alone.

  What it cannot prove: that the old NSIS uninstaller actually runs, because there
  is no old NSIS build to point at. The entry's removal is exercised; the Exec of
  the old uninstaller is only taken when its file exists.
#>
param(
  [Parameter(Mandatory = $true)][string]$Version,
  [string]$Older = "0.1.0"
)

$ErrorActionPreference = "Stop"
$root = Resolve-Path (Join-Path $PSScriptRoot "..\..")
$appDir = Join-Path $env:LOCALAPPDATA "Programs\KStudio One"
$dataDir = Join-Path $env:LOCALAPPDATA "in.kstudio.pro"
$docsDir = Join-Path ([Environment]::GetFolderPath("MyDocuments")) "KStudio One"
$key = "HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\{7A2C4E1B-9D3F-4B8E-9C61-2F5B8E4D7A10}_is1"
$nsisKey = "HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\KStudio One"

function Fail($message) { Write-Host "FAIL: $message"; exit 1 }
function Pass($message) { Write-Host "PASS: $message" }
function InstalledVersion { (Get-ItemProperty $key -ErrorAction SilentlyContinue).DisplayVersion }

function Run-Setup($setup, $arguments) {
  $p = Start-Process $setup -ArgumentList $arguments -Wait -PassThru
  return $p.ExitCode
}

# Build two installers from the same exe: the current version and an older one.
$setupNew = Join-Path $root "dist-installer\KStudioOne-Setup-$Version.exe"
& (Join-Path $PSScriptRoot "package-inno.ps1") -Version $Version -SkipBuild | Out-Null
if (-not (Test-Path $setupNew)) { Fail "no setup built at $setupNew" }
Copy-Item $setupNew (Join-Path $root "dist-installer\setup-new.exe") -Force

& (Join-Path $PSScriptRoot "package-inno.ps1") -Version $Older -SkipBuild | Out-Null
$setupOld = Join-Path $root "dist-installer\KStudioOne-Setup-$Older.exe"
if (-not (Test-Path $setupOld)) { Fail "no older setup built at $setupOld" }
Copy-Item $setupOld (Join-Path $root "dist-installer\setup-old.exe") -Force

$setupNew = Join-Path $root "dist-installer\setup-new.exe"
$setupOld = Join-Path $root "dist-installer\setup-old.exe"
$quiet = @("/VERYSILENT", "/SUPPRESSMSGBOXES", "/NORESTART")

# 1. silent install
$code = Run-Setup $setupNew ($quiet + "/LOG=$env:RUNNER_TEMP\install-new.log")
if ($code -ne 0) { Fail "install exited $code" }
if ((InstalledVersion) -ne $Version) { Fail "DisplayVersion is '$(InstalledVersion)', expected '$Version'" }
if (-not (Test-Path (Join-Path $appDir "unins000.exe"))) { Fail "no uninstaller in $appDir" }
Pass "silent install, version $Version recorded"

# 2. upgrade over itself, with data in place
New-Item -ItemType Directory -Force $dataDir | Out-Null
Set-Content (Join-Path $dataDir "kstudio.db") "survives"
New-Item -ItemType Directory -Force (Join-Path $docsDir "logs") | Out-Null
Set-Content (Join-Path $docsDir "logs\kstudio-2026-12-24.jsonl") '{"seq":1}'

$code = Run-Setup $setupNew ($quiet + "/LOG=$env:RUNNER_TEMP\install-upgrade.log")
if ($code -ne 0) { Fail "upgrade exited $code" }
if ((InstalledVersion) -ne $Version) { Fail "upgrade lost the version" }
if ((Get-Content (Join-Path $dataDir "kstudio.db")) -ne "survives") { Fail "upgrade touched the database" }
Pass "upgrade over itself kept the version and the data"

# 3. an older setup refuses, and obeys /FORCEDOWNGRADE
$code = Run-Setup $setupOld ($quiet + "/LOG=$env:RUNNER_TEMP\install-downgrade.log")
if ((InstalledVersion) -ne $Version) { Fail "an older setup replaced a newer one (exit $code)" }
Pass "older setup refused to install over $Version (exit $code)"

$code = Run-Setup $setupOld ($quiet + "/FORCEDOWNGRADE" + "/LOG=$env:RUNNER_TEMP\install-forced.log")
if ($code -ne 0) { Fail "forced downgrade exited $code" }
if ((InstalledVersion) -ne $Older) { Fail "forced downgrade left version '$(InstalledVersion)'" }
Pass "forced downgrade went through to $Older"

# back to the current version for the remaining exercises
$code = Run-Setup $setupNew ($quiet + "/FORCEDOWNGRADE" + "/LOG=$env:RUNNER_TEMP\install-back.log")
if ($code -ne 0) { Fail "reinstall exited $code" }

# 4. a stale NSIS entry is removed
New-Item -Path $nsisKey -Force | Out-Null
New-ItemProperty -Path $nsisKey -Name "DisplayName" -Value "KStudio One" -PropertyType String -Force | Out-Null
New-ItemProperty -Path $nsisKey -Name "UninstallString" -Value "C:\Program Files\KStudio One\Uninstall.exe" -PropertyType String -Force | Out-Null
$code = Run-Setup $setupNew ($quiet + "/LOG=$env:RUNNER_TEMP\install-nsis.log")
if ($code -ne 0) { Fail "install over a stale NSIS entry exited $code" }
if (Test-Path $nsisKey) { Fail "the old NSIS entry is still there" }
Pass "a stale NSIS entry is removed"

# 5. uninstall keeps the user's data
$code = Run-Setup (Join-Path $appDir "unins000.exe") $quiet
if ($code -ne 0) { Fail "uninstall exited $code" }
if (Test-Path (Join-Path $appDir "unins000.exe")) { Fail "the uninstaller left itself behind" }
if (-not (Test-Path (Join-Path $dataDir "kstudio.db"))) { Fail "uninstall deleted the database" }
if (-not (Test-Path (Join-Path $docsDir "logs\kstudio-2026-12-24.jsonl"))) { Fail "uninstall deleted the logs" }
Pass "uninstall removed the app and kept the data"

Write-Host "all installer exercises passed"
