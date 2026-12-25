$BATTERY = '{104EA319-6EE2-4701-BD47-8DDBF425BBE5} 2'
$CONNECTED = '{83DA6326-97A6-4088-9453-A1923F573B29} 15'

$pc = $null
$cim = Get-CimInstance -ClassName Win32_Battery -ErrorAction SilentlyContinue | Select-Object -First 1
if ($cim -and $null -ne $cim.EstimatedChargeRemaining) {
    $pc = [pscustomobject]@{
        percent = [int]$cim.EstimatedChargeRemaining
        charging = @(2, 3, 6, 7, 8, 9) -contains [int]$cim.BatteryStatus
    }
}

$nodes = @(Get-PnpDevice -PresentOnly -ErrorAction SilentlyContinue | Where-Object { $_.InstanceId -match '^BTH(ENUM|LE|LEDEVICE)\\' })
$levels = @{}
$linked = @{}
if ($nodes.Count -gt 0) {
    Get-PnpDeviceProperty -InstanceId @($nodes | ForEach-Object { $_.InstanceId }) -KeyName $BATTERY, $CONNECTED -ErrorAction SilentlyContinue |
        ForEach-Object {
            if ($_.KeyName -eq $BATTERY) { $levels[$_.InstanceId] = $_.Data }
            elseif ($_.Data -eq $true) { $linked[$_.InstanceId] = $true }
        }
}
$devices = @($nodes | ForEach-Object {
    [pscustomobject]@{ id = $_.InstanceId; name = $_.FriendlyName; percent = $levels[$_.InstanceId]; connected = $linked.ContainsKey($_.InstanceId) }
})

[pscustomobject]@{ pc = $pc; devices = $devices } | ConvertTo-Json -Compress -Depth 4
