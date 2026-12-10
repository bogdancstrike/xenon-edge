# Installs the Xenon Edge Claude Code hooks (approve permission prompts from the Xeneon Edge).
#   .\install-claude-hooks.ps1             install / update
#   .\install-claude-hooks.ps1 -Uninstall  remove
#   .\install-claude-hooks.ps1 -DryRun     print the resulting settings.json without writing
param([switch]$Uninstall, [switch]$DryRun)
$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
if (-not (Get-Command node -ErrorAction SilentlyContinue)) { throw 'Node.js is required (https://nodejs.org).' }
$hookArgs = @()
if ($Uninstall) { $hookArgs += '--uninstall' }
if ($DryRun) { $hookArgs += '--dry-run' }
& node (Join-Path $here 'install-hooks.mjs') @hookArgs
if ($LASTEXITCODE -ne 0) { throw "install-hooks.mjs failed ($LASTEXITCODE)" }
