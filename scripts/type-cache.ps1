function Import-CachedType([string]$Source) {
    $sha = [Security.Cryptography.SHA256]::Create()
    $hash = [BitConverter]::ToString($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($Source))).Replace('-', '').Substring(0, 16)
    $dir = Join-Path $PSScriptRoot '..\type-cache'
    $dll = Join-Path $dir "$hash.dll"
    try {
        if (-not (Test-Path -LiteralPath $dll)) {
            New-Item -ItemType Directory -Force $dir | Out-Null
            $temp = Join-Path $dir "$hash.$PID.tmp.dll"
            Add-Type -TypeDefinition $Source -OutputAssembly $temp -ErrorAction Stop
            try {
                Move-Item -LiteralPath $temp -Destination $dll -ErrorAction Stop
            } catch {
                if (-not (Test-Path -LiteralPath $dll)) { throw }
            } finally {
                Remove-Item -LiteralPath $temp -Force -ErrorAction SilentlyContinue
            }
        }
        Add-Type -Path $dll -ErrorAction Stop
    } catch {
        Add-Type -TypeDefinition $Source -ErrorAction Stop
    }
}
