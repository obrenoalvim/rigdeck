param(
    [int]$Self = 0
)

$me = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
$session = [System.Diagnostics.Process]::GetCurrentProcess().SessionId

$procs = @{}
$fields = 'ProcessId', 'ParentProcessId', 'ExecutablePath', 'SessionId', 'Name'
foreach ($p in @(Get-CimInstance -ClassName Win32_Process -Property $fields -ErrorAction Stop)) {
    $procs[[int]$p.ProcessId] = $p
}

$ancestors = New-Object System.Collections.Generic.List[int]
$cur = $Self
for ($i = 0; $i -lt 64 -and $cur -gt 0 -and $procs.ContainsKey($cur); $i++) {
    $ancestors.Add($cur)
    $cur = [int]$procs[$cur].ParentProcessId
}

$starts = @{}
$listeners = New-Object System.Collections.ArrayList
foreach ($l in @(Get-NetTCPConnection -State Listen -ErrorAction Stop)) {
    $ownerPid = [int]$l.OwningProcess
    $cim = $procs[$ownerPid]
    if (-not $cim) { continue }
    if (-not $starts.ContainsKey($ownerPid)) {
        $starts[$ownerPid] = try { [string][System.Diagnostics.Process]::GetProcessById($ownerPid).StartTime.ToFileTimeUtc() } catch { $null }
    }
    $started = $starts[$ownerPid]
    [void]$listeners.Add([pscustomobject]@{
        port = [int]$l.LocalPort
        address = [string]$l.LocalAddress
        pid = $ownerPid
        name = ([string]$cim.Name -replace '\.exe$', '')
        started = $started
        path = $cim.ExecutablePath
        user = $(if ($started) { $me } else { $null })
        session = [int]$cim.SessionId
    })
}

[pscustomobject]@{
    me = [pscustomobject]@{ user = $me; session = $session }
    windows = $env:SystemRoot
    ancestors = @($ancestors.ToArray())
    listeners = @($listeners.ToArray())
} | ConvertTo-Json -Compress -Depth 4
