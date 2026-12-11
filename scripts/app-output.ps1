param(
    [string]$Action = 'get',
    [int]$ProcessId,
    [string]$DeviceId = ''
)

if (-not ('RigdeckAppOutput.Native' -as [type])) {
    Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;

namespace RigdeckAppOutput {
    [Guid("ab3d4648-e242-459f-b02f-541c70306324"), InterfaceType(ComInterfaceType.InterfaceIsIInspectable)]
    internal interface IAudioPolicyConfigFactory {
        int add_CtxVolumeChange();
        int remove_CtxVolumeChanged();
        int add_RingerVibrateStateChanged();
        int remove_RingerVibrateStateChange();
        int SetVolumeGroupGainForId();
        int GetVolumeGroupGainForId();
        int GetActiveVolumeGroupForEndpointId();
        int GetVolumeGroupsForEndpoint();
        int GetCurrentVolumeContext();
        int SetVolumeGroupMuteForId();
        int GetVolumeGroupMuteForId();
        int SetRingerVibrateState();
        int GetRingerVibrateState();
        int SetPreferredChatApplication();
        int ResetPreferredChatApplication();
        int GetPreferredChatApplication();
        int GetCurrentChatApplications();
        int add_ChatContextChanged();
        int remove_ChatContextChanged();
        [PreserveSig] int SetPersistedDefaultAudioEndpoint(uint processId, int flow, int role, IntPtr deviceIdHString);
        [PreserveSig] int GetPersistedDefaultAudioEndpoint(uint processId, int flow, int role, out IntPtr deviceIdHString);
        [PreserveSig] int ClearAllPersistedApplicationDefaultEndpoints();
    }

    [Guid("2a59116d-6c4f-45e0-a74f-707e3fef9258"), InterfaceType(ComInterfaceType.InterfaceIsIInspectable)]
    internal interface IAudioPolicyConfigFactoryLegacy : IAudioPolicyConfigFactory {
    }

    public static class Native {
        const string ClassName = "Windows.Media.Internal.AudioPolicyConfig";
        const int NotFound = unchecked((int)0x80070490);

        [DllImport("combase.dll")]
        static extern int WindowsCreateString([MarshalAs(UnmanagedType.LPWStr)] string source, int length, out IntPtr hstring);

        [DllImport("combase.dll")]
        static extern IntPtr WindowsGetStringRawBuffer(IntPtr hstring, IntPtr length);

        [DllImport("combase.dll")]
        static extern int RoGetActivationFactory(IntPtr classId, ref Guid iid, [MarshalAs(UnmanagedType.IInspectable)] out object factory);

        static IAudioPolicyConfigFactory Factory() {
            IntPtr name;
            Marshal.ThrowExceptionForHR(WindowsCreateString(ClassName, ClassName.Length, out name));
            Guid primary = new Guid("ab3d4648-e242-459f-b02f-541c70306324");
            object factory;
            if (RoGetActivationFactory(name, ref primary, out factory) == 0) return (IAudioPolicyConfigFactory)factory;
            Guid legacy = new Guid("2a59116d-6c4f-45e0-a74f-707e3fef9258");
            if (RoGetActivationFactory(name, ref legacy, out factory) == 0) return (IAudioPolicyConfigFactoryLegacy)factory;
            throw new InvalidOperationException("AudioPolicyConfig indisponivel");
        }

        public static string Get(uint processId) {
            IntPtr hstring;
            int hr = Factory().GetPersistedDefaultAudioEndpoint(processId, 0, 1, out hstring);
            if (hr == NotFound) return null;
            Marshal.ThrowExceptionForHR(hr);
            if (hstring == IntPtr.Zero) return null;
            return Marshal.PtrToStringUni(WindowsGetStringRawBuffer(hstring, IntPtr.Zero));
        }

        public static void Set(uint processId, string deviceId) {
            IntPtr hstring = IntPtr.Zero;
            if (deviceId != null) Marshal.ThrowExceptionForHR(WindowsCreateString(deviceId, deviceId.Length, out hstring));
            IAudioPolicyConfigFactory factory = Factory();
            Marshal.ThrowExceptionForHR(factory.SetPersistedDefaultAudioEndpoint(processId, 0, 0, hstring));
            Marshal.ThrowExceptionForHR(factory.SetPersistedDefaultAudioEndpoint(processId, 0, 1, hstring));
        }
    }
}
"@
}

try {
    if ($Action -eq 'get') {
        $raw = [RigdeckAppOutput.Native]::Get([uint32]$ProcessId)
        $id = $null
        if ($raw) {
            $id = $raw.Replace('\\?\SWD#MMDEVAPI#', '').Replace('#{e6327cad-dcec-4949-ae8a-991e976a79d2}', '')
        }
        ConvertTo-Json @{ ok = $true; deviceId = $id } -Compress
    } elseif ($Action -eq 'set') {
        $hstring = $null
        if ($DeviceId) { $hstring = '\\?\SWD#MMDEVAPI#' + $DeviceId + '#{e6327cad-dcec-4949-ae8a-991e976a79d2}' }
        [RigdeckAppOutput.Native]::Set([uint32]$ProcessId, $hstring)
        ConvertTo-Json @{ ok = $true } -Compress
    }
} catch {
    ConvertTo-Json @{ ok = $false; error = $_.Exception.Message } -Compress
}
