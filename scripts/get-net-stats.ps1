$names = @(Get-NetAdapter | Where-Object { $_.Status -eq 'Up' } | ForEach-Object { $_.Name })
$rx = [int64]0
$tx = [int64]0
foreach ($s in (Get-NetAdapterStatistics | Where-Object { $names -contains $_.Name })) {
    $rx += [int64]$s.ReceivedBytes
    $tx += [int64]$s.SentBytes
}

$wlan = ''
try {
    $out = netsh wlan show interfaces 2>$null
    if ($LASTEXITCODE -eq 0) { $wlan = ($out | Out-String) }
} catch {
    $wlan = ''
}

Write-Output (@{ rx = $rx; tx = $tx; wlan = $wlan } | ConvertTo-Json -Compress)
