param(
    [string]$AppId,
    [string]$Name
)

Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @'
using System;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;

public static class AppTile {
    [StructLayout(LayoutKind.Sequential)] struct SIZE { public int cx, cy; }
    [StructLayout(LayoutKind.Sequential)] struct BITMAP {
        public int type, width, height, widthBytes;
        public short planes, bitsPixel;
        public IntPtr bits;
    }
    [ComImport, Guid("BCC18B79-BA16-442F-80C4-8A59C30C463B"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IShellItemImageFactory { void GetImage(SIZE size, int flags, out IntPtr bitmap); }
    [DllImport("shell32.dll", CharSet = CharSet.Unicode, PreserveSig = false)]
    static extern void SHCreateItemFromParsingName(string path, IntPtr context, ref Guid iid, [MarshalAs(UnmanagedType.Interface)] out object item);
    [DllImport("gdi32.dll")] static extern int GetObject(IntPtr handle, int size, out BITMAP bitmap);
    [DllImport("gdi32.dll")] static extern bool DeleteObject(IntPtr handle);

    public static string Png(string parsingName, int size) {
        var iid = new Guid("BCC18B79-BA16-442F-80C4-8A59C30C463B");
        object item;
        SHCreateItemFromParsingName(parsingName, IntPtr.Zero, ref iid, out item);
        IntPtr handle;
        ((IShellItemImageFactory)item).GetImage(new SIZE { cx = size, cy = size }, 0x104, out handle);
        try {
            BITMAP raw;
            GetObject(handle, Marshal.SizeOf(typeof(BITMAP)), out raw);
            using (var image = new Bitmap(raw.width, raw.height, raw.widthBytes, PixelFormat.Format32bppPArgb, raw.bits))
            using (var stream = new MemoryStream()) {
                image.RotateFlip(RotateFlipType.RotateNoneFlipY);
                image.Save(stream, ImageFormat.Png);
                return Convert.ToBase64String(stream.ToArray());
            }
        } finally { DeleteObject(handle); }
    }
}
'@

$folder = (New-Object -ComObject Shell.Application).NameSpace('shell:AppsFolder')
$item = if ($AppId) { $folder.ParseName($AppId) } else { $folder.Items() | Where-Object { $_.Name -eq $Name } | Select-Object -First 1 }
if (-not $item) { return 'null' }
@{ name = $item.Name; icon = [AppTile]::Png("shell:AppsFolder\$($item.Path)", 96) } | ConvertTo-Json -Compress
