param(
    [Parameter(Mandatory=$true)][string]$Text,
    [switch]$Enter
)

if (-not ('SendTextNative' -as [type])) { Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;

[StructLayout(LayoutKind.Explicit, Size = 40)]
public struct SendTextInput {
    [FieldOffset(0)] public uint type;
    [FieldOffset(8)] public ushort wVk;
    [FieldOffset(10)] public ushort wScan;
    [FieldOffset(12)] public uint dwFlags;
    [FieldOffset(16)] public uint time;
    [FieldOffset(24)] public IntPtr dwExtraInfo;
}

public static class SendTextNative {
    [DllImport("user32.dll", SetLastError = true)]
    public static extern uint SendInput(uint nInputs, SendTextInput[] pInputs, int cbSize);
}
"@ -ErrorAction Stop }

function New-TextInput([int]$Vk, [int]$Scan, [uint32]$Flags) {
    $item = New-Object SendTextInput
    $item.type = 1
    $item.wVk = [uint16]$Vk
    $item.wScan = [uint16]$Scan
    $item.dwFlags = [uint32]$Flags
    return $item
}

try {
    $KEYUP = 0x0002
    $UNICODE = 0x0004
    $VK_RETURN = 0x0D
    $VK_TAB = 0x09
    $events = New-Object 'System.Collections.Generic.List[SendTextInput]'

    foreach ($ch in $Text.ToCharArray()) {
        if ($ch -eq [char]13) { continue }
        if ($ch -eq [char]10) {
            $events.Add((New-TextInput $VK_RETURN 0 0))
            $events.Add((New-TextInput $VK_RETURN 0 $KEYUP))
        } elseif ($ch -eq [char]9) {
            $events.Add((New-TextInput $VK_TAB 0 0))
            $events.Add((New-TextInput $VK_TAB 0 $KEYUP))
        } else {
            $events.Add((New-TextInput 0 ([int]$ch) $UNICODE))
            $events.Add((New-TextInput 0 ([int]$ch) ($UNICODE -bor $KEYUP)))
        }
    }
    if ($Enter) {
        $events.Add((New-TextInput $VK_RETURN 0 0))
        $events.Add((New-TextInput $VK_RETURN 0 $KEYUP))
    }

    $size = [System.Runtime.InteropServices.Marshal]::SizeOf([type]'SendTextInput')
    $chunk = 100
    for ($i = 0; $i -lt $events.Count; $i += $chunk) {
        $n = [Math]::Min($chunk, $events.Count - $i)
        $batch = $events.GetRange($i, $n).ToArray()
        $sent = [SendTextNative]::SendInput([uint32]$n, $batch, $size)
        if ($sent -ne $n) {
            Write-Output (@{ ok = $false; error = 'o Windows nao aceitou todas as teclas do texto' } | ConvertTo-Json -Compress)
            exit 0
        }
        Start-Sleep -Milliseconds 5
    }
    Write-Output (@{ ok = $true } | ConvertTo-Json -Compress)
} catch {
    Write-Output (@{ ok = $false; error = $_.Exception.Message } | ConvertTo-Json -Compress)
}
