param(
    [Parameter(Mandatory)][int]$Index,
    [int]$MaxWidth = 1280,
    [int]$Quality = 70
)

Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type -Namespace Win -Name Dpi -MemberDefinition '[DllImport("user32.dll")] public static extern bool SetProcessDPIAware();'
[Win.Dpi]::SetProcessDPIAware() | Out-Null

$screens = [System.Windows.Forms.Screen]::AllScreens
if ($Index -lt 0 -or $Index -ge $screens.Length) { exit 2 }

$bounds = $screens[$Index].Bounds
$full = New-Object System.Drawing.Bitmap $bounds.Width, $bounds.Height
$graphics = [System.Drawing.Graphics]::FromImage($full)
$graphics.CopyFromScreen($bounds.X, $bounds.Y, 0, 0, $full.Size)
$graphics.Dispose()

$scale = [Math]::Min(1.0, $MaxWidth / $bounds.Width)
$width = [int]($bounds.Width * $scale)
$height = [int]($bounds.Height * $scale)
$small = New-Object System.Drawing.Bitmap $width, $height
$graphics = [System.Drawing.Graphics]::FromImage($small)
$graphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
$graphics.DrawImage($full, 0, 0, $width, $height)
$graphics.Dispose()
$full.Dispose()

$codec = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq 'image/jpeg' }
$params = New-Object System.Drawing.Imaging.EncoderParameters 1
$params.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter ([System.Drawing.Imaging.Encoder]::Quality), ([long]$Quality)
$stream = New-Object System.IO.MemoryStream
$small.Save($stream, $codec, $params)
$small.Dispose()

[Convert]::ToBase64String($stream.ToArray())
