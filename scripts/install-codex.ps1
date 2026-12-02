<#
.SYNOPSIS
  Sync shared Prompt Dock presets into Codex (CODEX_HOME/prompts/pdock-*.md & skill) and print MCP setup command.
  Never reads or modifies auth.json or config.toml automatically.
#>
param(
  [string]$CodexHome = '',
  [switch]$DryRun
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$rootDir = Split-Path -Parent $scriptDir
$cliScript = Join-Path $rootDir 'codex-prompt-dock\bin\codex-prompt-dock.mjs'
$mcpScript = Join-Path $rootDir 'codex-prompt-dock\mcp\server.mjs'

& node (Join-Path $scriptDir 'sync-core.mjs') --check
if ($LASTEXITCODE -ne 0) {
  throw 'core/ is out of sync. Run node scripts/sync-core.mjs first.'
}

$argsList = @($cliScript, 'sync')
if ($CodexHome) {
  $argsList += @('--codex-home', $CodexHome)
}

Write-Host "[prompt-dock] Sync CLI : node $($argsList -join ' ')"
if (-not $DryRun) {
  & node @argsList
  if ($LASTEXITCODE -ne 0) {
    throw "Codex sync failed with exit code $LASTEXITCODE"
  }
} else {
  Write-Host '[prompt-dock] DryRun enabled - no files written.'
}

Write-Host ''
Write-Host '[prompt-dock] To launch/attach Codex Desktop with the in-composer M1+D1 dock:'
Write-Host "  node `"$cliScript`" desktop"
Write-Host ''
Write-Host '[prompt-dock] To register the stdio MCP server in Codex, run:'
Write-Host "  codex mcp add prompt-dock -- node `"$mcpScript`""
Write-Host ''
Write-Host '[prompt-dock] To start the 127.0.0.1 M1+D1 companion UI:'
Write-Host "  node `"$cliScript`" companion --port 3590"
