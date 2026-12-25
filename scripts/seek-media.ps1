param([Parameter(Mandatory=$true)][int]$Position)

[Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager,Windows.Media.Control,ContentType=WindowsRuntime] | Out-Null
Add-Type -AssemblyName System.Runtime.WindowsRuntime

$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
})[0]

function Await-WinRtOperation($WinRtTask, $ResultType) {
    $asTask = $asTaskGeneric.MakeGenericMethod($ResultType)
    $netTask = $asTask.Invoke($null, @($WinRtTask))
    if (-not $netTask.Wait(3000)) { throw 'Windows nao respondeu a tempo' }
    return $netTask.Result
}

try {
    $mgrOp = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()
    $mgr = Await-WinRtOperation $mgrOp ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager])
    $session = $mgr.GetCurrentSession()
    if (-not $session) {
        Write-Output (@{ ok = $false; error = 'nada tocando' } | ConvertTo-Json -Compress)
        exit 0
    }
    $ticks = [TimeSpan]::FromSeconds($Position).Ticks
    $done = Await-WinRtOperation ($session.TryChangePlaybackPositionAsync($ticks)) ([bool])
    if ($done) { Write-Output (@{ ok = $true } | ConvertTo-Json -Compress) }
    else { Write-Output (@{ ok = $false; error = 'o player nao deixou mudar o tempo' } | ConvertTo-Json -Compress) }
} catch {
    Write-Output (@{ ok = $false; error = $_.Exception.Message } | ConvertTo-Json -Compress)
}
