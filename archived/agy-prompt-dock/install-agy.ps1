<#
.SYNOPSIS
  Install or uninstall `agy-prompt-dock` into Antigravity global plugins (~/.gemini/config/plugins/agy-prompt-dock).
#>
param(
  [switch]$Link,
  [switch]$Uninstall,
  [switch]$DryRun
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$rootDir = Split-Path -Parent $scriptDir
$srcDir = Join-Path $rootDir 'agy-prompt-dock'
$pluginsRoot = Join-Path $HOME '.gemini\config\plugins'
$dstDir = Join-Path $pluginsRoot 'agy-prompt-dock'

if (-not (Test-Path (Join-Path $srcDir 'plugin.json'))) {
  throw "Plugin source not found: $srcDir"
}

& node (Join-Path $scriptDir 'sync-core.mjs') --check
if ($LASTEXITCODE -ne 0) {
  throw 'core/ is out of sync. Run node scripts/sync-core.mjs first.'
}

if ($Uninstall) {
  Write-Host "[prompt-dock] Uninstall target: $dstDir"
  if ($DryRun) { Write-Host '[prompt-dock] DryRun enabled.'; exit 0 }
  if (Test-Path $dstDir) {
    $item = Get-Item $dstDir -Force
    if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) {
      [IO.Directory]::Delete($dstDir)
    } else {
      Remove-Item -Recurse -Force $dstDir
    }
    Write-Host '[prompt-dock] Removed agy-prompt-dock plugin.'
  } else {
    Write-Host '[prompt-dock] Not installed.'
  }
  exit 0
}

Write-Host "[prompt-dock] Source : $srcDir"
Write-Host "[prompt-dock] Target : $dstDir"
Write-Host "[prompt-dock] Mode   : $(if ($Link) { 'Junction (warning: Antigravity skips Windows ReparsePoint junctions)' } else { 'Copy (recommended)' })"
if ($Link) {
  Write-Warning 'Antigravity skips Windows Directory Junctions during plugin discovery. Re-run without -Link if the plugin does not appear.'
}
if ($DryRun) { Write-Host '[prompt-dock] DryRun enabled.'; exit 0 }

New-Item -ItemType Directory -Force -Path $pluginsRoot | Out-Null
if (Test-Path $dstDir) {
  $item = Get-Item $dstDir -Force
  if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) {
    [IO.Directory]::Delete($dstDir)
  } else {
    Remove-Item -Recurse -Force $dstDir
  }
}

if ($Link) {
  New-Item -ItemType Junction -Path $dstDir -Target $srcDir | Out-Null
} else {
  Copy-Item -Recurse -Force $srcDir $dstDir
}

Write-Host '[prompt-dock] Installed agy-prompt-dock! Reload Antigravity and open "快捷续行" from the side pane "+" menu or sidebar.'
