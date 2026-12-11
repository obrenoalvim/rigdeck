param(
    [string]$Action = 'list',
    [string]$Id = '',
    [string]$Flow = 'render'
)

if (-not ('RigdeckAudioDev.RigdeckDevEnum' -as [type])) {
    Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;

namespace RigdeckAudioDev {
    [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")]
    internal class MMDeviceEnumeratorClass { }

    [Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    internal interface IMMDevice {
        void Activate(IntPtr iid, int dwClsCtx, IntPtr pActivationParams, IntPtr ppInterface);
        void OpenPropertyStore(int stgmAccess, IntPtr ppProperties);
        void GetId([MarshalAs(UnmanagedType.LPWStr)] out string ppstrId);
        void GetState(out int pdwState);
    }

    [Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    internal interface IMMDeviceEnumerator {
        void EnumAudioEndpoints(int dataFlow, int dwStateMask, IntPtr ppDevices);
        void GetDefaultAudioEndpoint(int dataFlow, int role, out IMMDevice ppEndpoint);
        void GetDevice([MarshalAs(UnmanagedType.LPWStr)] string pwstrId, out IMMDevice ppDevice);
        void RegisterEndpointNotificationCallback(IntPtr pClient);
        void UnregisterEndpointNotificationCallback(IntPtr pClient);
    }

    public static class RigdeckDevEnum {
        public static string GetDefaultId(int dataFlow) {
            var enumerator = (IMMDeviceEnumerator)new MMDeviceEnumeratorClass();
            IMMDevice dev;
            enumerator.GetDefaultAudioEndpoint(dataFlow, 1, out dev);
            string id;
            dev.GetId(out id);
            return id;
        }
    }
}
"@
}

if (-not ('RigdeckAudioDev.RigdeckPolicyConfig' -as [type])) {
    Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;

namespace RigdeckAudioDev {
    [ComImport, Guid("870af99c-171d-4f9e-af0d-e63df40c2bc9")]
    internal class PolicyConfigClientClass { }

    [Guid("f8679f50-850a-41cf-9c72-430f290290c8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    internal interface IPolicyConfig {
        void GetMixFormat(IntPtr a, IntPtr b);
        void GetDeviceFormat(IntPtr a, int b, IntPtr c);
        void ResetDeviceFormat(IntPtr a);
        void SetDeviceFormat(IntPtr a, IntPtr b, IntPtr c);
        void GetProcessingPeriod(IntPtr a, int b, IntPtr c, IntPtr d);
        void SetProcessingPeriod(IntPtr a, IntPtr b);
        void GetShareMode(IntPtr a, IntPtr b);
        void SetShareMode(IntPtr a, IntPtr b);
        void GetPropertyValue(IntPtr a, int b, IntPtr c, IntPtr d);
        void SetPropertyValue(IntPtr a, int b, IntPtr c, IntPtr d);
        void SetDefaultEndpoint([MarshalAs(UnmanagedType.LPWStr)] string deviceId, int role);
        void SetEndpointVisibility(IntPtr a, int b);
    }

    public static class RigdeckPolicyConfig {
        public static void SetDefault(string deviceId) {
            var policy = (IPolicyConfig)new PolicyConfigClientClass();
            policy.SetDefaultEndpoint(deviceId, 0);
            policy.SetDefaultEndpoint(deviceId, 1);
            policy.SetDefaultEndpoint(deviceId, 2);
        }
    }
}
"@
}

function Get-DefaultEndpointId([int]$DataFlow) {
    try { return [RigdeckAudioDev.RigdeckDevEnum]::GetDefaultId($DataFlow) } catch { return '' }
}

function Get-Endpoints([string]$FlowName, [string]$DefaultId) {
    $base = "HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\MMDevices\Audio\$FlowName"
    $idPrefix = if ($FlowName -eq 'Render') { '{0.0.0.00000000}.' } else { '{0.0.1.00000000}.' }
    foreach ($key in Get-ChildItem -LiteralPath $base) {
        if ($key.GetValue('DeviceState') -ne 1) { continue }
        $props = $key.OpenSubKey('Properties')
        $name1 = [string]$props.GetValue('{a45c254e-df1c-4efd-8020-67d146a850e0},2')
        $name2 = [string]$props.GetValue('{b3f8fa53-0004-438e-9003-51a46e139bfc},6')
        $name = if ($name2) { "$name1 ($name2)" } else { $name1 }
        $id = "$idPrefix$($key.PSChildName)"
        $apo = $false
        $fx = $key.OpenSubKey('FxProperties')
        if ($fx) {
            foreach ($valueName in $fx.GetValueNames()) {
                if ("$($fx.GetValue($valueName))" -like '*{EACD2258-FCAC-4FF4-B36D-419E924A6D79}*') { $apo = $true }
            }
        }
        [pscustomobject]@{ id = $id; name = $name; default = ($id -eq $DefaultId); apo = $apo }
    }
}

if ($Action -eq 'list') {
    $result = [ordered]@{
        render  = @(Get-Endpoints 'Render' (Get-DefaultEndpointId 0))
        capture = @(Get-Endpoints 'Capture' (Get-DefaultEndpointId 1) | Select-Object id, name, default)
    }
    ConvertTo-Json $result -Depth 4 -Compress
} elseif ($Action -eq 'set-default') {
    try {
        [RigdeckAudioDev.RigdeckPolicyConfig]::SetDefault($Id)
        ConvertTo-Json @{ ok = $true } -Compress
    } catch {
        ConvertTo-Json @{ ok = $false; error = $_.Exception.Message } -Compress
    }
}
