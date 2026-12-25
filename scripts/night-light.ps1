param([int]$ParentPid)

Add-Type -TypeDefinition @'
using System.Runtime.InteropServices;
public static class ScreenTint {
    [StructLayout(LayoutKind.Sequential)]
    public struct ColorEffect {
        [MarshalAs(UnmanagedType.ByValArray, SizeConst = 25)] public float[] Matrix;
    }
    [DllImport("Magnification.dll")] static extern bool MagInitialize();
    [DllImport("Magnification.dll")] static extern bool MagSetFullscreenColorEffect(ref ColorEffect effect);
    public static bool Apply(float red, float green, float blue) {
        var effect = new ColorEffect { Matrix = new float[25] };
        effect.Matrix[0] = red;
        effect.Matrix[6] = green;
        effect.Matrix[12] = blue;
        effect.Matrix[18] = 1;
        effect.Matrix[24] = 1;
        return MagInitialize() && MagSetFullscreenColorEffect(ref effect);
    }
}
'@

$parent = Get-Process -Id $ParentPid -ErrorAction Stop
if (-not [ScreenTint]::Apply(1, 0.76, 0.5)) {
    [Console]::Out.WriteLine('erro')
    exit 1
}
[Console]::Out.WriteLine('ok')
$parent.WaitForExit()
