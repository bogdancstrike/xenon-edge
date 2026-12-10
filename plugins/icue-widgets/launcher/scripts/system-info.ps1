# Xenon Edge Macro Deck example: quick system summary.
# The last line printed is shown as the toast on the Xeneon Edge.
$os   = Get-CimInstance Win32_OperatingSystem
$cpu  = (Get-CimInstance Win32_Processor | Select-Object -First 1).Name.Trim()
$up   = (Get-Date) - $os.LastBootUpTime
$ramT = [math]::Round($os.TotalVisibleMemorySize / 1MB, 1)
$ramU = [math]::Round(($os.TotalVisibleMemorySize - $os.FreePhysicalMemory) / 1MB, 1)
$ramP = [math]::Round(100 * $ramU / $ramT)

Write-Output "CPU     : $cpu"
Write-Output "Memory  : $ramU / $ramT GB ($ramP%)"
Write-Output "Uptime  : $($up.Days)d $($up.Hours)h $($up.Minutes)m"
Write-Output "Windows : $($os.Caption) $($os.Version)"
Write-Output ("Up {0}d {1}h - RAM {2}% of {3} GB" -f $up.Days, $up.Hours, $ramP, $ramT)
