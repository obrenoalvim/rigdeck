param(
    [Parameter(Mandatory=$true)][int]$ProcessId
)

$proc = Get-Process -Id $ProcessId -ErrorAction SilentlyContinue
if (-not $proc) {
    Write-Output '{}'
    exit 0
}
$started = try { [string]$proc.StartTime.ToFileTimeUtc() } catch { $null }
Write-Output (@{ name = $proc.ProcessName; started = $started } | ConvertTo-Json -Compress)
