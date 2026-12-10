<#
  Xenon Edge Companion launcher.

  .\start.ps1              Start the companion in the background (no window) and open the settings page.
  .\start.ps1 -Foreground  Run it in this console with live logs (Ctrl+C to stop).
  .\start.ps1 -Stop        Stop the running companion.
  .\start.ps1 -Restart     Stop, then start again.
  .\start.ps1 -Status      Show whether it is running and which modules loaded.
  .\start.ps1 -Build       Rebuild every widget package into .\dist before starting.
  .\start.ps1 -Autostart   Start the companion automatically when you sign in to Windows.
  .\start.ps1 -NoAutostart Remove that autostart entry.
  -NoBrowser               Do not open the settings page.
#>
param(
  [switch]$Foreground,
  [switch]$Stop,
  [switch]$Restart,
  [switch]$Status,
  [switch]$Build,
  [switch]$Autostart,
  [switch]$NoAutostart,
  [switch]$NoBrowser
)

$ErrorActionPreference = 'Stop'
$Root      = Split-Path -Parent $MyInvocation.MyCommand.Path
$Companion = Join-Path $Root 'companion'
$DataDir   = Join-Path $Companion 'data'
$PidFile   = Join-Path $DataDir 'companion.pid'
$LogFile   = Join-Path $DataDir 'companion.log'
$Shortcut  = Join-Path ([Environment]::GetFolderPath('Startup')) 'Xenon Edge Companion.lnk'

function Get-Port {
  $port = 47850
  foreach ($f in @('config.default.json', 'config.json')) {
    $p = Join-Path $Companion $f
    if (Test-Path $p) {
      try { $c = Get-Content $p -Raw | ConvertFrom-Json; if ($c.port) { $port = [int]$c.port } } catch {}
    }
  }
  return $port
}
$Port = Get-Port
$Base = "http://127.0.0.1:$Port"

function Write-Step($msg)  { Write-Host "  > $msg" -ForegroundColor Cyan }
function Write-Ok($msg)    { Write-Host "  + $msg" -ForegroundColor Green }
function Write-Warn2($msg) { Write-Host "  ! $msg" -ForegroundColor Yellow }

function Test-Running {
  try { $r = Invoke-RestMethod -Uri "$Base/api/ping" -TimeoutSec 2; return [bool]$r.ok } catch { return $false }
}

function Get-Token {
  $t = Join-Path $DataDir 'token.txt'
  if (Test-Path $t) { return (Get-Content $t -Raw).Trim() }
  return $null
}

function Stop-Companion {
  $stopped = $false
  if (Test-Path $PidFile) {
    $procId = [int](Get-Content $PidFile -Raw).Trim()
    $p = Get-Process -Id $procId -ErrorAction SilentlyContinue
    if ($p -and $p.ProcessName -eq 'node') {
      Stop-Process -Id $procId -Force
      $stopped = $true
    }
    Remove-Item $PidFile -Force -ErrorAction SilentlyContinue
  }
  if (-not $stopped) {
    # Fallback: find a node process running this companion's server.mjs
    $script = (Join-Path $Companion 'server.mjs')
    Get-CimInstance Win32_Process -Filter "Name='node.exe'" |
      Where-Object { $_.CommandLine -and $_.CommandLine -like "*server.mjs*" -and ($_.CommandLine -like "*$script*" -or $_.CommandLine -like "*xenon-edge*") } |
      ForEach-Object { Stop-Process -Id $_.ProcessId -Force; $stopped = $true }
  }
  # Helper processes exit by themselves when node closes their stdin; clean up stragglers.
  Start-Sleep -Milliseconds 400
  Get-Process XenonHelper -ErrorAction SilentlyContinue |
    Where-Object { $_.Path -and $_.Path.StartsWith($Companion, [StringComparison]::OrdinalIgnoreCase) } |
    Stop-Process -Force -ErrorAction SilentlyContinue
  if ($stopped) { Write-Ok 'Companion stopped' } else { Write-Warn2 'Companion was not running' }
}

function Show-Status {
  if (-not (Test-Running)) { Write-Warn2 "Companion is not running on port $Port"; return }
  Write-Ok "Companion is running on $Base"
  $token = Get-Token
  try {
    $s = Invoke-RestMethod -Uri "$Base/api/core/status" -Headers @{ 'X-Xenon-Token' = $token } -TimeoutSec 3
    foreach ($prop in $s.modules.PSObject.Properties) {
      $m = $prop.Value
      $state = if ($m.ok) { 'ok' } else { 'needs setup' }
      $color = if ($m.ok) { 'Green' } else { 'Yellow' }
      $msg = if ($m.error -and $m.error -ne '-') { $m.error } else { '' }
      Write-Host ("    {0,-14} " -f $prop.Name) -NoNewline
      Write-Host ("{0,-12}" -f $state) -ForegroundColor $color -NoNewline
      Write-Host $msg
    }
    if (-not $s.helper) { Write-Warn2 'Native helper is not running (audio, keys and icons unavailable)' }
  } catch { Write-Warn2 "Could not read module status: $($_.Exception.Message)" }
}

function Assert-Node {
  $node = Get-Command node -ErrorAction SilentlyContinue
  if (-not $node) { throw 'Node.js was not found on PATH. Install Node.js 20 or newer from https://nodejs.org and run this again.' }
  $v = (& node -v).TrimStart('v')
  if ([int]($v.Split('.')[0]) -lt 20) { throw "Node.js $v is too old; version 20 or newer is required." }
  return $node.Source
}

function Ensure-Helper {
  $exe = Join-Path $Companion 'native\XenonHelper.exe'
  $src = Join-Path $Companion 'native\XenonHelper.cs'
  if (-not (Test-Path $exe) -or ((Get-Item $src).LastWriteTime -gt (Get-Item $exe).LastWriteTime)) {
    Write-Step 'Building native helper (audio, keys, icons)...'
    & powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $Companion 'native\build-helper.ps1') | Out-Null
    if (Test-Path $exe) { Write-Ok 'Native helper built' } else { Write-Warn2 'Native helper build failed; audio and launcher features will be limited' }
  }
}

function Open-Settings {
  if ($NoBrowser) { return }
  Start-Process "http://localhost:$Port/"
}

# ---------------------------------------------------------------- actions

Write-Host ''
Write-Host '  Xenon Edge Companion' -ForegroundColor White

if ($Status) { Show-Status; return }
if ($Stop)   { Stop-Companion; return }

if ($NoAutostart) {
  if (Test-Path $Shortcut) { Remove-Item $Shortcut -Force; Write-Ok 'Autostart removed' } else { Write-Warn2 'Autostart was not set up' }
  return
}

if ($Autostart) {
  $ws = New-Object -ComObject WScript.Shell
  $lnk = $ws.CreateShortcut($Shortcut)
  $lnk.TargetPath = (Get-Command powershell).Source
  $lnk.Arguments = "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$($MyInvocation.MyCommand.Path)`" -NoBrowser"
  $lnk.WorkingDirectory = $Root
  $lnk.WindowStyle = 7
  $lnk.Description = 'Starts the Xenon Edge Companion for the iCUE widgets'
  $lnk.Save()
  Write-Ok "Autostart added: $Shortcut"
}

if ($Restart) { Stop-Companion }

$nodeExe = Assert-Node

if ($Build) {
  Write-Step 'Building widget packages...'
  Push-Location $Root
  try { & $nodeExe build.mjs; if ($LASTEXITCODE -ne 0) { throw 'Widget build failed' } } finally { Pop-Location }
  Write-Ok "Packages are in $(Join-Path $Root 'dist')"
}

if (Test-Running) {
  Write-Ok "Already running on $Base"
  Open-Settings
  return
}

Ensure-Helper
New-Item -ItemType Directory -Force $DataDir | Out-Null

if ($Foreground) {
  Write-Step "Running in this window on $Base (Ctrl+C to stop)"
  Push-Location $Companion
  try { & $nodeExe server.mjs --verbose } finally { Pop-Location }
  return
}

Write-Step 'Starting in the background...'
$proc = Start-Process -FilePath $nodeExe -ArgumentList 'server.mjs' -WorkingDirectory $Companion -WindowStyle Hidden -PassThru
Set-Content -Path $PidFile -Value $proc.Id -Encoding ascii

$ok = $false
for ($i = 0; $i -lt 40; $i++) {
  Start-Sleep -Milliseconds 250
  if ($proc.HasExited) { break }
  if (Test-Running) { $ok = $true; break }
}

if (-not $ok) {
  Remove-Item $PidFile -Force -ErrorAction SilentlyContinue
  Write-Warn2 "The companion did not start. Last log lines ($LogFile):"
  if (Test-Path $LogFile) { Get-Content $LogFile -Tail 15 | ForEach-Object { Write-Host "    $_" } }
  Write-Warn2 'Run  .\start.ps1 -Foreground  to see the error directly.'
  exit 1
}

Write-Ok "Running on $Base (pid $($proc.Id))"
Show-Status
Write-Host ''
Write-Host "  Settings page: http://localhost:$Port/" -ForegroundColor White
Write-Host '  Stop with:     .\start.ps1 -Stop' -ForegroundColor DarkGray
Open-Settings
