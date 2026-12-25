param([Parameter(Mandatory=$true)][long]$Hwnd)

Add-Type @"
using System;
using System.Runtime.InteropServices;
public class Win32Focus {
    [DllImport("user32.dll")] public static extern bool IsWindow(IntPtr hWnd);
    [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr hWnd);
    [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
    [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
    [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] public static extern void SwitchToThisWindow(IntPtr hWnd, bool altTab);
}
"@

$h = [IntPtr]$Hwnd
if (-not [Win32Focus]::IsWindow($h)) { throw 'janela nao existe mais' }
if ([Win32Focus]::IsIconic($h)) { [Win32Focus]::ShowWindow($h, 9) | Out-Null }
[Win32Focus]::SetForegroundWindow($h) | Out-Null
if ([Win32Focus]::GetForegroundWindow() -ne $h) { [Win32Focus]::SwitchToThisWindow($h, $true) }
for ($i = 0; $i -lt 5 -and [Win32Focus]::GetForegroundWindow() -ne $h; $i++) { Start-Sleep -Milliseconds 50 }
Write-Output (@{ ok = ([Win32Focus]::GetForegroundWindow() -eq $h) } | ConvertTo-Json -Compress)
