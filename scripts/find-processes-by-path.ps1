param(
    [Parameter(Mandatory=$true)][string]$Path
)

$targets = @($Path)
if ($Path -match '\.lnk$' -and (Test-Path -LiteralPath $Path)) {
    $link = (New-Object -ComObject WScript.Shell).CreateShortcut($Path)
    if ($link.TargetPath) { $targets += $link.TargetPath }
}

$found = @(Get-CimInstance Win32_Process -Property ProcessId, Name, ExecutablePath, CommandLine | Where-Object { $_.ProcessId -ne $PID } | Where-Object {
    $proc = $_
    $targets | Where-Object {
        ($proc.ExecutablePath -and $proc.ExecutablePath.IndexOf($_, [StringComparison]::OrdinalIgnoreCase) -ge 0) -or
        ($proc.CommandLine -and $proc.CommandLine.IndexOf($_, [StringComparison]::OrdinalIgnoreCase) -ge 0)
    }
} | ForEach-Object {
    @{ pid = [int]$_.ProcessId; name = $_.Name; exe = $_.ExecutablePath; cmd = $_.CommandLine }
})

ConvertTo-Json -Compress -Depth 3 -InputObject @{ targets = $targets; processes = $found }
