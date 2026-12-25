param(
    [int]$Index = -1,
    [int]$Level = -1
)

Add-Type -AssemblyName System.Windows.Forms

if (-not ('RigDeckBrightness' -as [type])) {
    Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;

public static class RigDeckBrightness
{
    [StructLayout(LayoutKind.Sequential)]
    struct POINT { public int X; public int Y; }

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    struct PHYSICAL_MONITOR
    {
        public IntPtr Handle;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)]
        public string Description;
    }

    [DllImport("user32.dll")] static extern IntPtr MonitorFromPoint(POINT pt, uint flags);
    [DllImport("dxva2.dll")] static extern bool GetNumberOfPhysicalMonitorsFromHMONITOR(IntPtr hMonitor, out uint count);
    [DllImport("dxva2.dll")] static extern bool GetPhysicalMonitorsFromHMONITOR(IntPtr hMonitor, uint count, [Out] PHYSICAL_MONITOR[] monitors);
    [DllImport("dxva2.dll")] static extern bool GetMonitorBrightness(IntPtr monitor, out uint min, out uint current, out uint max);
    [DllImport("dxva2.dll")] static extern bool SetMonitorBrightness(IntPtr monitor, uint value);
    [DllImport("dxva2.dll")] static extern bool DestroyPhysicalMonitors(uint count, [In] PHYSICAL_MONITOR[] monitors);

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    struct DISPLAY_DEVICE
    {
        public int Size;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string Name;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string Text;
        public int Flags;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string Id;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string Key;
    }

    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern bool EnumDisplayDevices(string device, uint index, ref DISPLAY_DEVICE info, uint flags);

    public static string InstanceName(string screen)
    {
        DISPLAY_DEVICE info = new DISPLAY_DEVICE();
        info.Size = Marshal.SizeOf(typeof(DISPLAY_DEVICE));
        if (!EnumDisplayDevices(screen, 0, ref info, 1) || info.Id == null) return "";
        string[] parts = info.Id.Replace("\\\\?\\", "").Split('#');
        return parts.Length < 3 ? "" : parts[0] + "\\" + parts[1] + "\\" + parts[2] + "_0";
    }

    static int WithFirst(int x, int y, Func<IntPtr, int> action)
    {
        POINT pt;
        pt.X = x;
        pt.Y = y;
        IntPtr hmon = MonitorFromPoint(pt, 2);
        uint count;
        if (!GetNumberOfPhysicalMonitorsFromHMONITOR(hmon, out count) || count == 0) return -1;
        PHYSICAL_MONITOR[] monitors = new PHYSICAL_MONITOR[count];
        try
        {
            if (!GetPhysicalMonitorsFromHMONITOR(hmon, count, monitors)) return -1;
            return action(monitors[0].Handle);
        }
        finally
        {
            DestroyPhysicalMonitors(count, monitors);
        }
    }

    public static int Level(int x, int y)
    {
        return WithFirst(x, y, h =>
        {
            uint min, current, max;
            if (!GetMonitorBrightness(h, out min, out current, out max) || max <= min) return -1;
            return (int)Math.Round(((double)current - min) * 100.0 / ((double)max - min));
        });
    }

    public static bool SetLevel(int x, int y, int level)
    {
        return WithFirst(x, y, h =>
        {
            uint min, current, max;
            if (!GetMonitorBrightness(h, out min, out current, out max) || max <= min) return 0;
            uint value = min + (uint)Math.Round((max - (double)min) * level / 100.0);
            return SetMonitorBrightness(h, value) ? 1 : 0;
        }) == 1;
    }
}
"@
}

$screens = @([System.Windows.Forms.Screen]::AllScreens)
$panels = @(Get-CimInstance -Namespace root/wmi -ClassName WmiMonitorBrightness -ErrorAction SilentlyContinue)
$panelMethods = @(Get-CimInstance -Namespace root/wmi -ClassName WmiMonitorBrightnessMethods -ErrorAction SilentlyContinue)

$entries = @()
for ($i = 0; $i -lt $screens.Count; $i++) {
    $bounds = $screens[$i].Bounds
    $x = $bounds.X + [int]($bounds.Width / 2)
    $y = $bounds.Y + [int]($bounds.Height / 2)
    $kind = 'none'
    $shown = $null
    $panel = $null
    $ddc = [RigDeckBrightness]::Level($x, $y)
    if ($ddc -ge 0) {
        $kind = 'ddc'
        $shown = $ddc
    } else {
        $instance = [RigDeckBrightness]::InstanceName($screens[$i].DeviceName)
        $panel = $panels | Where-Object { $_.InstanceName -eq $instance } | Select-Object -First 1
        if ($panel) {
            $kind = 'panel'
            $shown = [int]$panel.CurrentBrightness
        }
    }
    $entries += [PSCustomObject]@{
        index = $i
        name  = "Monitor $($i + 1)"
        level = $shown
        kind  = $kind
        x     = $x
        y     = $y
        panel = if ($panel) { $panel.InstanceName } else { $null }
    }
}

if ($Index -lt 0) {
    ConvertTo-Json -InputObject @($entries | Select-Object index, name, level) -Compress
    return
}

$entry = $entries | Where-Object { $_.index -eq $Index } | Select-Object -First 1
if (-not $entry) { throw 'monitor desconhecido' }
if ($Level -lt 0 -or $Level -gt 100) { throw 'brilho fora de 0 a 100' }

switch ($entry.kind) {
    'ddc' {
        if (-not [RigDeckBrightness]::SetLevel($entry.x, $entry.y, $Level)) { throw 'falha ao mudar o brilho do monitor' }
    }
    'panel' {
        $method = $panelMethods | Where-Object { $_.InstanceName -eq $entry.panel } | Select-Object -First 1
        Invoke-CimMethod -InputObject $method -MethodName WmiSetBrightness -Arguments @{ Timeout = 1; Brightness = $Level } | Out-Null
    }
    default { throw 'monitor nao aceita mudar o brilho pelo PC' }
}

ConvertTo-Json -InputObject @{ ok = $true } -Compress
