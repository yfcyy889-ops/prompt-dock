[CmdletBinding()]
param(
  [ValidateSet('both', 'cchaha', 'codex')]
  [string]$Target = 'both',
  [switch]$DryRun,
  [switch]$Uninstall
)

$ErrorActionPreference = 'Stop'

$RepoRoot = Resolve-Path (Join-Path $PSScriptRoot '..')
$NodeExe = (Get-Command node -ErrorAction Stop).Source
$LauncherDir = Join-Path $env:LOCALAPPDATA 'prompt-dock\launchers'
$DesktopDir = [Environment]::GetFolderPath('Desktop')

function Find-CcHahaIcon {
  $candidates = @(
    (Join-Path $env:LOCALAPPDATA 'Programs\Claude Code Haha\Claude Code Haha.exe'),
    (Join-Path $env:ProgramFiles 'Claude Code Haha\Claude Code Haha.exe')
  )
  foreach ($p in $candidates) {
    if ($p -and (Test-Path -LiteralPath $p)) { return "$p,0" }
  }
  return 'shell32.dll,25'
}

function Find-CodexIcon {
  try {
    $loc = (Get-AppxPackage OpenAI.Codex -ErrorAction SilentlyContinue | Select-Object -First 1).InstallLocation
    if ($loc) {
      $exe = Join-Path $loc 'app\Codex.exe'
      if (Test-Path -LiteralPath $exe) { return "$exe,0" }
    }
  } catch {}
  $fallback = Join-Path $env:LOCALAPPDATA 'Programs\Codex\Codex.exe'
  if (Test-Path -LiteralPath $fallback) { return "$fallback,0" }
  return 'shell32.dll,25'
}

$Specs = @()
if ($Target -in @('both', 'cchaha')) {
  $Specs += [pscustomobject]@{
    Id          = 'cchaha'
    DisplayName = 'cc-haha 快捷续行'
    VbsPath     = Join-Path $LauncherDir 'cchaha-prompt-dock.vbs'
    LnkPath     = Join-Path $DesktopDir 'cc-haha 快捷续行.lnk'
    Command     = "`"$NodeExe`" `"$($RepoRoot.Path)\cchaha-prompt-dock\bin\cchaha-prompt-dock.mjs`" --gui"
    WorkDir     = $RepoRoot.Path
    Icon        = Find-CcHahaIcon
    Description = 'Launch cc-haha with Prompt Dock (M1 peeking tabs + ghost text + D1 shared presets)'
  }
}
if ($Target -in @('both', 'codex')) {
  $Specs += [pscustomobject]@{
    Id          = 'codex'
    DisplayName = 'Codex 快捷续行'
    VbsPath     = Join-Path $LauncherDir 'codex-prompt-dock.vbs'
    LnkPath     = Join-Path $DesktopDir 'Codex 快捷续行.lnk'
    Command     = "`"$NodeExe`" `"$($RepoRoot.Path)\codex-prompt-dock\bin\codex-prompt-dock.mjs`" desktop --gui"
    WorkDir     = $RepoRoot.Path
    Icon        = Find-CodexIcon
    Description = 'Launch or attach Codex Desktop with Prompt Dock (M1 peeking tabs + ghost text + D1 shared presets)'
  }
}

if ($Uninstall) {
  foreach ($s in $Specs) {
    if ($DryRun) {
      Write-Host "[DryRun] Would remove $($s.LnkPath) and $($s.VbsPath)"
      continue
    }
    if (Test-Path -LiteralPath $s.LnkPath) { Remove-Item -LiteralPath $s.LnkPath -Force }
    if (Test-Path -LiteralPath $s.VbsPath) { Remove-Item -LiteralPath $s.VbsPath -Force }
    Write-Host "[Removed] $($s.DisplayName)"
  }
  exit 0
}

if (-not $DryRun) {
  New-Item -ItemType Directory -Force -Path $LauncherDir | Out-Null
}

$wsh = if (-not $DryRun) { New-Object -ComObject WScript.Shell } else { $null }

foreach ($s in $Specs) {
  if ($DryRun) {
    Write-Host "[DryRun] Shortcut: $($s.LnkPath)"
    Write-Host "[DryRun] Silent VBS: $($s.VbsPath) -> $($s.Command)"
    Write-Host "[DryRun] Icon: $($s.Icon)"
    continue
  }

  $escapedCmd = $s.Command.Replace('"', '""')
  $vbsContent = @(
    'Option Explicit',
    'Dim shell',
    'Set shell = CreateObject("WScript.Shell")',
    "shell.Run `"$escapedCmd`", 0, False"
  ) -join "`r`n"
  # Write UTF-16 LE BOM so Windows Script Host handles Unicode paths reliably
  [System.IO.File]::WriteAllText($s.VbsPath, $vbsContent + "`r`n", [System.Text.Encoding]::Unicode)

  $sc = $wsh.CreateShortcut($s.LnkPath)
  $sc.TargetPath = (Join-Path $env:WINDIR 'System32\wscript.exe')
  $sc.Arguments = "//nologo `"$($s.VbsPath)`""
  $sc.WorkingDirectory = $s.WorkDir
  $sc.IconLocation = $s.Icon
  $sc.Description = $s.Description
  $sc.Save()

  Write-Host "[Created] $($s.LnkPath) (silent launcher -> $($s.VbsPath))"
}
