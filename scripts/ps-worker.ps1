[Console]::InputEncoding = New-Object System.Text.UTF8Encoding $false
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false
. "$PSScriptRoot\audio-lib.ps1"
Import-CachedType @"
using System;
using System.Runtime.InteropServices;
namespace Win {
    public static class WorkerDpi {
        [DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(IntPtr value);
    }
}
"@
[Win.WorkerDpi]::SetProcessDpiAwarenessContext([IntPtr]-4) | Out-Null

while ($null -ne ($line = [Console]::In.ReadLine())) {
    $req = $null
    $res = try {
        $req = $line | ConvertFrom-Json
        if ($req.op -eq 'script') {
            $params = @{}
            if ($req.args) { $req.args.psobject.Properties | ForEach-Object { $params[$_.Name] = $_.Value } }
            $out = & (Join-Path $PSScriptRoot $req.script) @params | Out-String
            @{ id = $req.id; ok = $true; stdout = $out }
        } elseif ($req.op -eq 'state') {
            $state = Get-AudioState
            @{ id = $req.id; ok = $true; master = $state.master; mic = $state.mic; sessions = $state.sessions }
        } else {
            $vol = if ($null -ne $req.volume) { [Nullable[int]][int]$req.volume } else { $null }
            $mut = if ($null -ne $req.muted) { [Nullable[bool]][bool]$req.muted } else { $null }
            Set-AudioVolume -Target $req.target -ProcessId ([int]$req.pid) -Volume $vol -Muted $mut
            @{ id = $req.id; ok = $true }
        }
    } catch {
        @{ id = $req.id; ok = $false; error = $_.Exception.Message }
    }
    [Console]::Out.WriteLine(($res | ConvertTo-Json -Compress -Depth 5))
    [Console]::Out.Flush()
}
