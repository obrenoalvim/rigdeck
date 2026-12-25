param(
    [Parameter(Mandatory=$true)][string]$Text
)

try {
    Set-Clipboard -Value $Text
    Write-Output (@{ ok = $true } | ConvertTo-Json -Compress)
} catch {
    Write-Output (@{ ok = $false; error = $_.Exception.Message } | ConvertTo-Json -Compress)
}
