<#
  Build the KStudio One Windows installer with Inno Setup.

  Tauri's own Windows bundlers are NSIS and MSI; Inno is not one of them. So the
  app is built without a bundle and packaged here. Nothing in this script signs
  anything: there is no certificate yet, and an unsigned setup shows the same
  SmartScreen warning the NSIS build did.
#>
param(
  [string]$Version = "0.2.0",
  [switch]$SkipBuild
)

$ErrorActionPreference = "Stop"
$root = Resolve-Path (Join-Path $PSScriptRoot "..\..")
Push-Location $root
try {
  if (-not $SkipBuild) {
    if (-not (Test-Path "node_modules")) { npm ci }
    npm run build:desktop -- --no-bundle
    if ($LASTEXITCODE -ne 0) { throw "tauri build failed" }
  }

  $target = Join-Path $root "apps\desktop\src-tauri\target\release"
  $exe = Get-ChildItem $target -Filter *.exe |
    Where-Object { $_.Name -notmatch 'setup|uninst|installer' } |
    Sort-Object LastWriteTime -Descending |
    Select-Object -First 1
  if (-not $exe) { throw "no built exe under $target" }

  $iscc = @(
    "${env:ProgramFiles(x86)}\Inno Setup 6\ISCC.exe",
    "$env:ProgramFiles\Inno Setup 6\ISCC.exe"
  ) | Where-Object { Test-Path $_ } | Select-Object -First 1
  if (-not $iscc) { throw "ISCC.exe not found; install Inno Setup 6" }

  & $iscc "/DAppVersion=$Version" "/DAppExe=$($exe.Name)" "installer\kstudio-one.iss"
  if ($LASTEXITCODE -ne 0) { throw "ISCC failed" }

  $setup = Get-ChildItem "dist-installer" -Filter "*.exe" | Sort-Object LastWriteTime -Descending | Select-Object -First 1
  $hash = (Get-FileHash $setup.FullName -Algorithm SHA256).Hash.ToLower()
  Write-Host "setup : $($setup.FullName)"
  Write-Host "bytes : $($setup.Length)"
  Write-Host "sha256: $hash"
  "sha256 $hash  $($setup.Name)" | Out-File "$($setup.DirectoryName)\SHA256SUMS.txt" -Encoding ascii
}
finally {
  Pop-Location
}
