param(
    [Parameter(Mandatory=$true)][string]$PathsJson
)

$paths = @(ConvertFrom-Json -InputObject $PathsJson)
$map = @{}
foreach ($p in $paths) {
    $desc = $null
    try {
        if (Test-Path -LiteralPath $p) {
            $desc = (Get-Item -LiteralPath $p).VersionInfo.FileDescription
        }
    } catch {
        $desc = $null
    }
    $map[$p] = $desc
}
$map | ConvertTo-Json -Compress
