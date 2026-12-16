if (-not ('RigDeckFg' -as [type])) {
    Add-Type @"
using System;
using System.Runtime.InteropServices;
public class RigDeckFg {
    [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);
}
"@
}

$result = @{ fps = $null; app = $null; rtss = $false }
$map = $null
$view = $null
try {
    $map = [System.IO.MemoryMappedFiles.MemoryMappedFile]::OpenExisting('RTSSSharedMemoryV2', [System.IO.MemoryMappedFiles.MemoryMappedFileRights]::Read)
    $view = $map.CreateViewAccessor(0, 0, [System.IO.MemoryMappedFiles.MemoryMappedFileAccess]::Read)
    if ($view.ReadUInt32(0) -eq 0x52545353) {
        $result.rtss = $true
        $entrySize = $view.ReadUInt32(8)
        $offset = $view.ReadUInt32(12)
        $count = $view.ReadUInt32(16)
        [uint32]$fgPid = 0
        [RigDeckFg]::GetWindowThreadProcessId([RigDeckFg]::GetForegroundWindow(), [ref]$fgPid) | Out-Null
        $now = [int64][Environment]::TickCount -band 0xFFFFFFFFL
        for ($i = 0; $i -lt $count; $i++) {
            $base = [int64]$offset + $i * $entrySize
            $procId = $view.ReadUInt32($base)
            if ($procId -eq 0) { continue }
            $t0 = [int64]$view.ReadUInt32($base + 268)
            $t1 = [int64]$view.ReadUInt32($base + 272)
            $frames = $view.ReadUInt32($base + 276)
            if ($t1 -le $t0 -or [math]::Abs($now - $t1) -gt 2000) { continue }
            if ($null -ne $result.fps -and $procId -ne $fgPid) { continue }
            $bytes = New-Object byte[] 260
            $view.ReadArray($base + 4, $bytes, 0, 260) | Out-Null
            $path = [System.Text.Encoding]::Default.GetString($bytes).Split([char]0)[0]
            $result.fps = [int][math]::Round(1000.0 * $frames / ($t1 - $t0))
            $result.app = [System.IO.Path]::GetFileNameWithoutExtension($path)
            if ($procId -eq $fgPid) { break }
        }
    }
} catch [System.IO.FileNotFoundException] {
} finally {
    if ($view) { $view.Dispose() }
    if ($map) { $map.Dispose() }
}
$result | ConvertTo-Json -Compress
