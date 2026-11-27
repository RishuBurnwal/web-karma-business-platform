param([int]$PidNum = 0)
$p = Get-Process -Id $PidNum -ErrorAction SilentlyContinue
if (-not $p) { Write-Output "NO-PROC-$PidNum"; exit }
$c1 = $p.TotalProcessorTime.TotalMilliseconds
Start-Sleep -Milliseconds 1500
$p.Refresh()
$c2 = $p.TotalProcessorTime.TotalMilliseconds
Write-Output ("PID=" + $PidNum + " CPU-MS-DELTA=" + [math]::Round($c2 - $c1, 1))
Write-Output ("THREADS=" + $p.Threads.Count + " WS-MB=" + [math]::Round($p.WorkingSet64 / 1MB, 1))
