[Console]::InputEncoding = New-Object System.Text.UTF8Encoding $false
$ErrorActionPreference = 'Stop'

Add-Type @"
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
public static class TouchInput {
    [StructLayout(LayoutKind.Sequential)]
    struct MOUSEINPUT {
        public int dx;
        public int dy;
        public uint mouseData;
        public uint dwFlags;
        public uint time;
        public IntPtr dwExtraInfo;
    }
    [StructLayout(LayoutKind.Sequential)]
    struct KEYBDINPUT {
        public ushort wVk;
        public ushort wScan;
        public uint dwFlags;
        public uint time;
        public IntPtr dwExtraInfo;
    }
    [StructLayout(LayoutKind.Explicit)]
    struct INPUT {
        [FieldOffset(0)] public uint type;
        [FieldOffset(8)] public MOUSEINPUT mi;
        [FieldOffset(8)] public KEYBDINPUT ki;
    }
    [DllImport("user32.dll", SetLastError = true)]
    static extern uint SendInput(uint nInputs, INPUT[] pInputs, int cbSize);
    public static bool Mouse(uint flags, int dx, int dy, int data) {
        INPUT input = new INPUT();
        input.type = 0;
        input.mi.dx = dx;
        input.mi.dy = dy;
        input.mi.mouseData = unchecked((uint)data);
        input.mi.dwFlags = flags;
        return SendInput(1, new INPUT[] { input }, Marshal.SizeOf(typeof(INPUT))) == 1;
    }
    static INPUT Kbd(ushort vk, ushort scan, uint flags) {
        INPUT input = new INPUT();
        input.type = 1;
        input.ki.wVk = vk;
        input.ki.wScan = scan;
        bool extended = (vk >= 0x25 && vk <= 0x28) || vk == 0x5B;
        input.ki.dwFlags = extended ? flags | 0x0001 : flags;
        return input;
    }
    static bool Send(List<INPUT> inputs) {
        return SendInput((uint)inputs.Count, inputs.ToArray(), Marshal.SizeOf(typeof(INPUT))) == (uint)inputs.Count;
    }
    public static bool Text(string text) {
        List<INPUT> inputs = new List<INPUT>();
        foreach (char c in text) {
            inputs.Add(Kbd(0, c, 0x0004));
            inputs.Add(Kbd(0, c, 0x0004 | 0x0002));
        }
        return Send(inputs);
    }
    public static bool Key(ushort[] mods, ushort vk) {
        List<INPUT> inputs = new List<INPUT>();
        foreach (ushort mod in mods) inputs.Add(Kbd(mod, 0, 0));
        inputs.Add(Kbd(vk, 0, 0));
        inputs.Add(Kbd(vk, 0, 0x0002));
        for (int i = mods.Length - 1; i >= 0; i--) inputs.Add(Kbd(mods[i], 0, 0x0002));
        return Send(inputs);
    }
}
"@

$flags = @{
    left  = @(0x0002, 0x0004)
    right = @(0x0008, 0x0010)
}
$held = @{ left = $false; right = $false }
$keyCodes = @{ ESC = 0x1B; TAB = 0x09; ENTER = 0x0D; BACKSPACE = 0x08; LEFT = 0x25; UP = 0x26; RIGHT = 0x27; DOWN = 0x28 }
$modCodes = @{ ctrl = 0x11; alt = 0x12; shift = 0x10; win = 0x5B }

function Invoke-TouchAction($action) {
    switch ($action.op) {
        'move' { return [TouchInput]::Mouse(0x0001, [int]$action.dx, [int]$action.dy, 0) }
        'text' { return [TouchInput]::Text([string]$action.text) }
        'key' {
            $name = [string]$action.key
            if ($name.Length -eq 1) { $vk = [int][char]$name } else { $vk = $keyCodes[$name] }
            $mods = @($action.mods | ForEach-Object { [uint16]$modCodes[$_] })
            return [TouchInput]::Key([uint16[]]$mods, [uint16]$vk)
        }
        'scroll' { return [TouchInput]::Mouse(0x0800, 0, 0, [int]$action.dy) }
        'down' {
            if (-not [TouchInput]::Mouse($flags[$action.button][0], 0, 0, 0)) { return $false }
            $held[$action.button] = $true
            return $true
        }
        'up' {
            if (-not [TouchInput]::Mouse($flags[$action.button][1], 0, 0, 0)) { return $false }
            $held[$action.button] = $false
            return $true
        }
        'click' {
            if (-not [TouchInput]::Mouse($flags[$action.button][0], 0, 0, 0)) { return $false }
            return [TouchInput]::Mouse($flags[$action.button][1], 0, 0, 0)
        }
        default { return $false }
    }
}

function Release-Held {
    foreach ($button in @('left', 'right')) {
        if ($held[$button]) {
            [void][TouchInput]::Mouse($flags[$button][1], 0, 0, 0)
            $held[$button] = $false
        }
    }
}

try {
    while ($null -ne ($line = [Console]::In.ReadLine())) {
        $id = 0
        try {
            $request = $line | ConvertFrom-Json
            $id = $request.id
            $ok = $true
            foreach ($action in @($request.actions)) {
                if (-not (Invoke-TouchAction $action)) {
                    $ok = $false
                    break
                }
            }
            Write-Output (@{ id = $id; ok = $ok } | ConvertTo-Json -Compress)
        } catch {
            Write-Output (@{ id = $id; ok = $false } | ConvertTo-Json -Compress)
        }
    }
} finally {
    Release-Held
}
