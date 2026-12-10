# Compiles XenonHelper.exe with the C# compiler that ships with Windows (.NET Framework 4.x).
$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$csc = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
if (-not (Test-Path $csc)) { $csc = Join-Path $env:WINDIR 'Microsoft.NET\Framework\v4.0.30319\csc.exe' }
if (-not (Test-Path $csc)) { throw 'csc.exe (.NET Framework 4) not found' }
$fx = Split-Path $csc
& $csc /nologo /optimize+ /platform:x64 /target:exe `
  "/out:$here\XenonHelper.exe" `
  "/reference:$fx\System.Web.Extensions.dll" `
  /reference:System.Drawing.dll `
  "$here\XenonHelper.cs"
if ($LASTEXITCODE -ne 0) { throw "csc failed with exit code $LASTEXITCODE" }
Write-Host "Built $here\XenonHelper.exe"
