param(
    [Parameter(Mandatory=$true)][ValidateSet('lock','display-off','sleep','restart','shutdown')][string]$Action
)

if (-not ('PowerNative' -as [type])) { Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
using System.Threading;

public static class PowerNative {
    [DllImport("user32.dll")] public static extern bool LockWorkStation();
    [DllImport("user32.dll")] public static extern IntPtr PostMessage(IntPtr hWnd, uint Msg, IntPtr wParam, IntPtr lParam);
    [DllImport("powrprof.dll")] public static extern bool SetSuspendState(bool hibernate, bool forceCritical, bool disableWakeEvent);

    public static void SuspendAfter(int delayMs) {
        new Thread(() => {
            Thread.Sleep(delayMs);
            SetSuspendState(false, false, false);
        }) { IsBackground = true }.Start();
    }
}
"@ -ErrorAction Stop }

try {
    switch ($Action) {
        'lock' {
            [PowerNative]::LockWorkStation() | Out-Null
        }
        'display-off' {
            [PowerNative]::PostMessage([IntPtr]0xFFFF, 0x0112, [IntPtr]0xF170, [IntPtr]2) | Out-Null
        }
        'sleep' {
            [PowerNative]::SuspendAfter(1500)
        }
        'restart' {
            & shutdown.exe /r /t 0 | Out-Null
            if ($LASTEXITCODE -ne 0) { throw "shutdown.exe saiu com codigo $LASTEXITCODE" }
        }
        'shutdown' {
            & shutdown.exe /s /t 0 | Out-Null
            if ($LASTEXITCODE -ne 0) { throw "shutdown.exe saiu com codigo $LASTEXITCODE" }
        }
    }
    Write-Output (@{ ok = $true } | ConvertTo-Json -Compress)
} catch {
    Write-Output (@{ ok = $false; error = $_.Exception.Message } | ConvertTo-Json -Compress)
}
