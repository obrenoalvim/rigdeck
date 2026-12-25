[Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager,Windows.Media.Control,ContentType=WindowsRuntime] | Out-Null
[Windows.Storage.Streams.RandomAccessStreamReference,Windows.Storage,ContentType=WindowsRuntime] | Out-Null
[Windows.Storage.Streams.IRandomAccessStream,Windows.Storage,ContentType=WindowsRuntime] | Out-Null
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
        Write-Output (@{ mime = $null } | ConvertTo-Json -Compress)
        exit 0
    }

    $propsOp = $session.TryGetMediaPropertiesAsync()
    $props = Await-WinRtOperation $propsOp ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties])
    $thumb = $props.Thumbnail
    if (-not $thumb) {
        Write-Output (@{ mime = $null } | ConvertTo-Json -Compress)
        exit 0
    }

    $streamOp = $thumb.OpenReadAsync()
    $stream = Await-WinRtOperation $streamOp ([Windows.Storage.Streams.IRandomAccessStreamWithContentType])
    $inputStream = [Windows.Storage.Streams.IRandomAccessStream].GetMethod('GetInputStreamAt').Invoke($stream, @([uint64]0))
    $netStream = [System.IO.WindowsRuntimeStreamExtensions]::AsStreamForRead($inputStream)
    $ms = New-Object System.IO.MemoryStream
    $netStream.CopyTo($ms)
    $bytes = $ms.ToArray()
    $mime = if ($bytes.Length -ge 4 -and $bytes[0] -eq 0x89 -and $bytes[1] -eq 0x50 -and $bytes[2] -eq 0x4E -and $bytes[3] -eq 0x47) { 'image/png' } else { 'image/jpeg' }

    Write-Output (@{ mime = $mime; base64 = [Convert]::ToBase64String($bytes) } | ConvertTo-Json -Compress)
} catch {
    Write-Output (@{ mime = $null; error = $_.Exception.Message } | ConvertTo-Json -Compress)
}
