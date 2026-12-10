ConvertTo-Json -Compress -InputObject @(Get-Process | Select-Object -ExpandProperty ProcessName -Unique)
