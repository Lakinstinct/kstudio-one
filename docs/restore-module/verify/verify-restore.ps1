# KStudio One — one command on the 4 GB machine
#
#   powershell -ExecutionPolicy Bypass -File verify-restore.ps1
#
# It never stops on a path that cannot run. Each path either runs and reports
# its measured peak memory, or prints "not available here" with the reason and
# moves on. The report at the end covers all three.
param(
  [string]$App    = ".\KStudioOne.exe",
  [string]$Models = "$env:LOCALAPPDATA\KStudioOne\models",
  [string]$Image  = "",
  [string]$Out    = ".\verify-report"
)

$ErrorActionPreference = "Continue"
Write-Host "KStudio One - restoration path check" -ForegroundColor Cyan
Write-Host ""

# GPU and driver, printed once, so the report says which machine it came from.
try {
  $gpu = Get-CimInstance Win32_VideoController | Select-Object Name, DriverVersion, AdapterRAM
  foreach ($g in $gpu) {
    Write-Host ("GPU    : {0}" -f $g.Name)
    Write-Host ("Driver : {0}" -f $g.DriverVersion)
    if ($g.AdapterRAM) { Write-Host ("VRAM   : {0:N0} MB" -f ($g.AdapterRAM / 1MB)) }
  }
} catch {
  Write-Host "GPU    : could not be read (Win32_VideoController unavailable)" -ForegroundColor Yellow
}
Write-Host ("OS     : {0}" -f [System.Environment]::OSVersion.VersionString)
Write-Host ("Models : {0}" -f $Models)
Write-Host ""

if (-not (Test-Path $App)) {
  Write-Host "The app was not found at $App." -ForegroundColor Yellow
  Write-Host "Pass the path: verify-restore.ps1 -App C:\path\to\KStudioOne.exe"
  exit 1
}

$args = @("--verify-restore", "--models", $Models, "--out", $Out)
if ($Image -ne "") { $args += @("--image", $Image) }

& $App @args
$code = $LASTEXITCODE

Write-Host ""
if (Test-Path "$Out\report.json") {
  Write-Host "Report: $Out\report.json" -ForegroundColor Green
  Write-Host "Send that file back. It holds the measured peak memory per path."
} else {
  Write-Host "No report was written. The app exited with code $code." -ForegroundColor Yellow
}
