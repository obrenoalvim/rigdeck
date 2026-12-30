if (-not (Test-Path function:Import-CachedType)) { . "$PSScriptRoot\type-cache.ps1" }
if (-not ('OpenWindowEnum' -as [type])) {
Import-CachedType @"
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;

public class OpenWindowEnum {
    public delegate bool EnumProc(IntPtr hWnd, IntPtr lParam);
    [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc lpEnumFunc, IntPtr lParam);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr hWnd);
    [DllImport("user32.dll")] static extern int GetWindowTextLength(IntPtr hWnd);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr hWnd, StringBuilder lpString, int nMaxCount);
    [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr hWnd, uint uCmd);
    [DllImport("user32.dll")] static extern IntPtr GetWindowLongPtr(IntPtr hWnd, int nIndex);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);
    [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr hwnd, int dwAttribute, out int pvAttribute, int cbAttribute);

    public class Row {
        public long hwnd;
        public int pid;
        public string title;
    }

    public static List<Row> Collect() {
        var rows = new List<Row>();
        EnumWindows((h, l) => {
            if (!IsWindowVisible(h)) return true;
            int len = GetWindowTextLength(h);
            if (len == 0) return true;
            if (GetWindow(h, 4) != IntPtr.Zero) return true;
            if ((GetWindowLongPtr(h, -20).ToInt64() & 0x80) != 0) return true;
            int cloaked;
            DwmGetWindowAttribute(h, 14, out cloaked, 4);
            if (cloaked != 0) return true;
            var sb = new StringBuilder(len + 1);
            GetWindowText(h, sb, sb.Capacity);
            uint pid;
            GetWindowThreadProcessId(h, out pid);
            rows.Add(new Row { hwnd = h.ToInt64(), pid = (int)pid, title = sb.ToString() });
            return true;
        }, IntPtr.Zero);
        return rows;
    }
}
"@
}

$result = @(foreach ($r in [OpenWindowEnum]::Collect()) {
    $proc = Get-Process -Id $r.pid -ErrorAction SilentlyContinue
    if (-not $proc) { continue }
    $exePath = $null
    try { $exePath = $proc.Path } catch {}
    [PSCustomObject]@{
        hwnd        = $r.hwnd
        pid         = $r.pid
        title       = $r.title
        processName = $proc.ProcessName
        exePath     = $exePath
    }
})

ConvertTo-Json -Compress -Depth 3 -InputObject @($result)
