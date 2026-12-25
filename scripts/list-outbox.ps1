param(
    [Parameter(Mandatory=$true)][string]$Dir
)

$blocked = [IO.FileAttributes]'Hidden, System'
$names = @(Get-ChildItem -LiteralPath $Dir -File -Force | Where-Object { -not ($_.Attributes -band $blocked) } | ForEach-Object { $_.Name })
ConvertTo-Json -InputObject $names -Compress
