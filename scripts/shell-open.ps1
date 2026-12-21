param(
    [Parameter(Mandatory=$true)][string]$Target
)

$SWC_DESKTOP = 8
$SWFO_NEEDDISPATCH = 1
$hwnd = 0
$desktop = (New-Object -ComObject Shell.Application).Windows().FindWindowSW(0, 0, $SWC_DESKTOP, [ref]$hwnd, $SWFO_NEEDDISPATCH)
if (-not $desktop) { throw 'Explorer do Windows nao esta rodando' }

$dir = if ([System.IO.File]::Exists($Target)) { [System.IO.Path]::GetDirectoryName($Target) } else { '' }
$desktop.Document.Application.ShellExecute($Target, '', $dir, 'open', 1)
