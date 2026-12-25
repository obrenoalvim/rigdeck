param(
    [Parameter(Mandatory=$true)][string]$Op,
    [long]$Hwnd = 0,
    [string]$ProcessName = '',
    [int]$X = 0,
    [int]$Y = 0,
    [int]$Width = 0,
    [int]$Height = 0,
    [bool]$On = $false,
    [bool]$Restore = $false
)

Add-Type @"
using System;
using System.Text;
using System.Runtime.InteropServices;
public class Win32WindowAction {
    [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] public static extern IntPtr GetWindow(IntPtr hWnd, uint uCmd);
    [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hWnd);
    [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr hWnd);
    [DllImport("user32.dll")] public static extern bool IsZoomed(IntPtr hWnd);
    [DllImport("user32.dll")] public static extern int GetWindowLong(IntPtr hWnd, int nIndex);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr hWnd, StringBuilder text, int count);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetClassName(IntPtr hWnd, StringBuilder name, int count);
    [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, ref RECT rect);
    [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
    [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr hWnd, IntPtr hWndInsertAfter, int X, int Y, int cx, int cy, uint uFlags);
    [DllImport("dwmapi.dll")] public static extern int DwmGetWindowAttribute(IntPtr hWnd, int attribute, ref RECT rect, int size);
    [DllImport("dwmapi.dll", EntryPoint = "DwmGetWindowAttribute")] public static extern int DwmGetWindowFlag(IntPtr hWnd, int attribute, ref int value, int size);
    [DllImport("user32.dll")] public static extern IntPtr GetTopWindow(IntPtr hWnd);
    [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint processId);
    public struct RECT { public int Left, Top, Right, Bottom; }
}
"@

$excludedClasses = @('Progman', 'WorkerW', 'Shell_TrayWnd', 'Shell_SecondaryTrayWnd')
$rectSize = [Runtime.InteropServices.Marshal]::SizeOf([type]'Win32WindowAction+RECT')

function Get-Title($h) {
    $sb = New-Object System.Text.StringBuilder 512
    [Win32WindowAction]::GetWindowText($h, $sb, 512) | Out-Null
    $sb.ToString()
}

function Get-ClassName($h) {
    $sb = New-Object System.Text.StringBuilder 256
    [Win32WindowAction]::GetClassName($h, $sb, 256) | Out-Null
    $sb.ToString()
}

function Test-UsableWindow($h) {
    if (-not [Win32WindowAction]::IsWindowVisible($h)) { return $false }
    if (([Win32WindowAction]::GetWindowLong($h, -20) -band 0x80) -ne 0) { return $false }
    $cloaked = 0
    [Win32WindowAction]::DwmGetWindowFlag($h, 14, [ref]$cloaked, 4) | Out-Null
    if ($cloaked -ne 0) { return $false }
    $title = Get-Title $h
    if (-not $title -or $title -like 'RigDeck*') { return $false }
    return -not ($excludedClasses -contains (Get-ClassName $h))
}

function Find-Target {
    if ($ProcessName) {
        $ids = @(Get-Process -Name $ProcessName -ErrorAction SilentlyContinue | ForEach-Object { $_.Id })
        $h = [Win32WindowAction]::GetTopWindow([IntPtr]::Zero)
    } else {
        $h = [Win32WindowAction]::GetForegroundWindow()
    }
    for ($i = 0; $i -lt 2000 -and $h -ne [IntPtr]::Zero; $i++) {
        if ($ProcessName) {
            $owner = [uint32]0
            [Win32WindowAction]::GetWindowThreadProcessId($h, [ref]$owner) | Out-Null
            if ($ids -contains [int]$owner -and (Test-UsableWindow $h)) { return $h }
        } elseif (-not [Win32WindowAction]::IsIconic($h) -and (Test-UsableWindow $h)) {
            return $h
        }
        $h = [Win32WindowAction]::GetWindow($h, 2)
    }
    return [IntPtr]::Zero
}

function Get-VisibleRect($h) {
    $r = New-Object Win32WindowAction+RECT
    if ([Win32WindowAction]::DwmGetWindowAttribute($h, 9, [ref]$r, $rectSize) -ne 0) {
        [Win32WindowAction]::GetWindowRect($h, [ref]$r) | Out-Null
    }
    $r
}

function Set-VisibleRect($hwnd, $left, $top, $w, $height) {
    $outer = New-Object Win32WindowAction+RECT
    [Win32WindowAction]::GetWindowRect($hwnd, [ref]$outer) | Out-Null
    $visible = Get-VisibleRect $hwnd
    $dl = $visible.Left - $outer.Left
    $dt = $visible.Top - $outer.Top
    $dr = $outer.Right - $visible.Right
    $db = $outer.Bottom - $visible.Bottom
    $SWP_NOZORDER = 0x0004
    $SWP_NOACTIVATE = 0x0010
    [Win32WindowAction]::SetWindowPos($hwnd, [IntPtr]::Zero, $left - $dl, $top - $dt, $w + $dl + $dr, $height + $dt + $db, $SWP_NOZORDER -bor $SWP_NOACTIVATE)
}

if ($Op -eq 'desktop') {
    (New-Object -ComObject Shell.Application).ToggleDesktop()
    Write-Output (@{ ok = $true } | ConvertTo-Json -Compress)
    exit 0
}

$h = if ($Hwnd -ne 0) { [IntPtr]$Hwnd } else { Find-Target }

if ($Op -eq 'state') {
    if ($h -eq [IntPtr]::Zero) {
        Write-Output (@{ ok = $true; found = $false } | ConvertTo-Json -Compress)
        exit 0
    }
    if ($Restore -and [Win32WindowAction]::IsIconic($h)) {
        [Win32WindowAction]::ShowWindow($h, 9) | Out-Null
        Start-Sleep -Milliseconds 250
    }
    $r = Get-VisibleRect $h
    $exStyle = [Win32WindowAction]::GetWindowLong($h, -20)
    Write-Output (@{
        ok = $true
        found = $true
        hwnd = $h.ToInt64()
        left = $r.Left
        top = $r.Top
        right = $r.Right
        bottom = $r.Bottom
        zoomed = [Win32WindowAction]::IsZoomed($h)
        minimized = [Win32WindowAction]::IsIconic($h)
        topmost = (($exStyle -band 0x8) -ne 0)
    } | ConvertTo-Json -Compress)
    exit 0
}

$SW_MINIMIZE = 6
$SW_MAXIMIZE = 3
$SW_RESTORE = 9
$SWP_NOSIZE = 0x0001
$SWP_NOMOVE = 0x0002
$SWP_NOACTIVATE = 0x0010

$changed = $true
switch ($Op) {
    'minimize' {
        [Win32WindowAction]::ShowWindow($h, $SW_MINIMIZE) | Out-Null
        $changed = [Win32WindowAction]::IsIconic($h)
    }
    'maximize' {
        [Win32WindowAction]::ShowWindow($h, $SW_MAXIMIZE) | Out-Null
        $changed = [Win32WindowAction]::IsZoomed($h)
    }
    'restore' {
        [Win32WindowAction]::ShowWindow($h, $SW_RESTORE) | Out-Null
        $changed = -not [Win32WindowAction]::IsZoomed($h)
    }
    'topmost' {
        $after = if ($On) { [IntPtr]-1 } else { [IntPtr]-2 }
        $changed = [Win32WindowAction]::SetWindowPos($h, $after, 0, 0, 0, 0, $SWP_NOSIZE -bor $SWP_NOMOVE -bor $SWP_NOACTIVATE)
    }
    'place' {
        if ([Win32WindowAction]::IsIconic($h) -or [Win32WindowAction]::IsZoomed($h)) {
            [Win32WindowAction]::ShowWindow($h, $SW_RESTORE) | Out-Null
        }
        Set-VisibleRect $h $X $Y $Width $Height | Out-Null
        $changed = Set-VisibleRect $h $X $Y $Width $Height
    }
    default { throw "operacao de janela desconhecida: $Op" }
}
Write-Output (@{ ok = $changed } | ConvertTo-Json -Compress)
