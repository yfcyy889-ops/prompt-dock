<#
.SYNOPSIS
  Install or uninstall local `dsh-prompt-dock` plugin into DeepSeek Harness (Desktop & Web).
.DESCRIPTION
  Uses DSH's own bundled `dsh.cmd plugin` CLI (never modifies app.asar or host binaries).
  Defaults to installing into BOTH `desktop` and `web` profiles so Web UI and Desktop Electron
  share the exact same plugin code and `%USERPROFILE%\.prompt-dock\presets.json`.
#>
param(
  [ValidateSet('both', 'desktop', 'web')]
  [string]$Profile = 'both',
  [switch]$Link,
  [switch]$Uninstall,
  [switch]$DryRun
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$rootDir = Split-Path -Parent $scriptDir
$pkgDir = Join-Path $rootDir 'dsh-prompt-dock'

if (-not (Test-Path (Join-Path $pkgDir 'package.json'))) {
  throw "Plugin package not found at: $pkgDir"
}

$dshCmd = $null
$pathCmd = Get-Command dsh -ErrorAction SilentlyContinue
if ($pathCmd) {
  $dshCmd = $pathCmd.Source
} else {
  $bundled = Join-Path $env:LOCALAPPDATA 'Programs\DeepSeek Harness\resources\runtime\cli\bin\dsh.cmd'
  if (Test-Path $bundled) {
    $dshCmd = $bundled
  }
}

if (-not $dshCmd) {
  throw 'DeepSeek Harness CLI (dsh / dsh.cmd) not found. Please install DSH or add it to PATH.'
}

$syncScript = Join-Path $scriptDir 'sync-core.mjs'
if (Test-Path $syncScript) {
  & node $syncScript --check
  if ($LASTEXITCODE -ne 0) {
    throw 'core/ and dsh-prompt-dock/lib/core/ are out of sync. Run scripts/sync-core.mjs first.'
  }
}

$targets = if ($Profile -eq 'both') { @('desktop', 'web') } else { @($Profile) }
$spec = if ($Link) { "link:$pkgDir" } else { $pkgDir }

# Safety check: DSH forbids mutating the `desktop` profile while the Desktop GUI app is open.
if (($targets -contains 'desktop') -and (-not $DryRun)) {
  $desktopGui = Get-Process -ErrorAction SilentlyContinue | Where-Object {
    $_.ProcessName -eq 'DeepSeek Harness' -and $_.MainWindowHandle -ne 0
  }
  if ($desktopGui) {
    throw 'DeepSeek Harness Desktop is currently open. Please quit it first before modifying the `desktop` profile (or run with `-Profile web` only).'
  }
}

Write-Host "[prompt-dock] DSH CLI  : $dshCmd"
Write-Host "[prompt-dock] Profiles : $($targets -join ', ')"
Write-Host "[prompt-dock] Spec     : $spec"

$failed = @()
foreach ($target in $targets) {
  $cliArgs = if ($Uninstall) {
    @('plugin', '--profile', $target, 'remove', 'dsh-prompt-dock')
  } else {
    @('plugin', '--profile', $target, 'add', $spec)
  }
  Write-Host "[prompt-dock] -> [$target] $($cliArgs -join ' ')"
  if ($DryRun) {
    continue
  }
  $prevEap = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  & $dshCmd @cliArgs
  $exitCode = $LASTEXITCODE
  $ErrorActionPreference = $prevEap
  if ($exitCode -ne 0) {
    Write-Warning "[prompt-dock] Failed for profile '$target' (exit code $exitCode)."
    $failed += $target
  } else {
    Write-Host "[prompt-dock] OK: profile '$target' updated."
  }
}

if ($DryRun) {
  Write-Host '[prompt-dock] DryRun enabled - no changes made.'
  exit 0
}

if ($failed.Count -gt 0) {
  throw "One or more profiles failed: $($failed -join ', ')"
}

Write-Host '[prompt-dock] All target profiles updated! Restart or open DSH Desktop / DSH Web to use.'
