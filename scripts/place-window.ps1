param(
    [Parameter(Mandatory=$true)][string]$ProcessName,
    [Parameter(Mandatory=$true)][int]$X,
    [Parameter(Mandatory=$true)][int]$Y,
    [Parameter(Mandatory=$true)][int]$Width,
    [Parameter(Mandatory=$true)][int]$Height,
    [switch]$Fullscreen,
    [int]$TimeoutSec = 60,
    [int]$NoWindowGraceSec = 5
)

Add-Type @"
using System;
using System.Runtime.InteropServices;
public class Win32Place {
    [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr hWnd, IntPtr hWndInsertAfter, int X, int Y, int cx, int cy, uint uFlags);
    [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
    [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
    [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr hWnd);
    [DllImport("user32.dll")] public static extern bool IsZoomed(IntPtr hWnd);
    [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT rect);
    public struct RECT { public int Left, Top, Right, Bottom; }
}
"@

$deadline = (Get-Date).AddSeconds($TimeoutSec)
$noWindowDeadline = $null
$proc = $null
while ((Get-Date) -lt $deadline) {
    $proc = Get-Process -Name $ProcessName -ErrorAction SilentlyContinue |
        Where-Object { $_.MainWindowHandle -ne [IntPtr]::Zero } |
        Select-Object -First 1
    if ($proc) { break }

    $anyProc = Get-Process -Name $ProcessName -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($anyProc) {
        if (-not $noWindowDeadline) { $noWindowDeadline = (Get-Date).AddSeconds($NoWindowGraceSec) }
        if ((Get-Date) -ge $noWindowDeadline) {
            $started = try { [string]$anyProc.StartTime.ToFileTimeUtc() } catch { $null }
            Write-Output (@{
                ok = $true
                pid = $anyProc.Id
                name = $anyProc.ProcessName
                started = $started
                note = "processo '$ProcessName' rodando sem janela visivel -- posicionamento pulado, PID capturado pro hold-to-close"
            } | ConvertTo-Json -Compress)
            exit 0
        }
    }
    Start-Sleep -Milliseconds 150
}

if (-not $proc) {
    Write-Output (@{ ok = $false; error = "window not found for process '$ProcessName' within ${TimeoutSec}s" } | ConvertTo-Json -Compress)
    exit 0
}

$hwnd = $proc.MainWindowHandle
$SWP_NOSIZE = 0x0001
$SW_RESTORE = 9
$SW_MAXIMIZE = 3

if ($Fullscreen) {
    [Win32Place]::ShowWindow($hwnd, $SW_RESTORE) | Out-Null
    [Win32Place]::SetWindowPos($hwnd, [IntPtr]::Zero, $X, $Y, 0, 0, $SWP_NOSIZE) | Out-Null
    [Win32Place]::ShowWindow($hwnd, $SW_MAXIMIZE) | Out-Null
} else {
    if ([Win32Place]::IsIconic($hwnd)) { [Win32Place]::ShowWindow($hwnd, $SW_RESTORE) | Out-Null }
    $r = New-Object Win32Place+RECT
    [Win32Place]::GetWindowRect($hwnd, [ref]$r) | Out-Null
    $w = $r.Right - $r.Left
    $h = $r.Bottom - $r.Top
    $cx = $r.Left + $w / 2
    $cy = $r.Top + $h / 2
    if ($cx -lt $X -or $cx -ge ($X + $Width) -or $cy -lt $Y -or $cy -ge ($Y + $Height)) {
        $wasMaximized = [Win32Place]::IsZoomed($hwnd)
        if ($wasMaximized) { [Win32Place]::ShowWindow($hwnd, $SW_RESTORE) | Out-Null }
        [Win32Place]::GetWindowRect($hwnd, [ref]$r) | Out-Null
        $left = $X + [Math]::Max(0, [int](($Width - ($r.Right - $r.Left)) / 2))
        $top = $Y + [Math]::Max(0, [int](($Height - ($r.Bottom - $r.Top)) / 2))
        [Win32Place]::SetWindowPos($hwnd, [IntPtr]::Zero, $left, $top, 0, 0, $SWP_NOSIZE) | Out-Null
        if ($wasMaximized) { [Win32Place]::ShowWindow($hwnd, $SW_MAXIMIZE) | Out-Null }
    }
}
[Win32Place]::SetForegroundWindow($hwnd) | Out-Null

$started = try { [string]$proc.StartTime.ToFileTimeUtc() } catch { $null }
Write-Output (@{ ok = $true; pid = $proc.Id; name = $proc.ProcessName; started = $started } | ConvertTo-Json -Compress)
