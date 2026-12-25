Add-Type -AssemblyName System.Windows.Forms

$result = @{ ok = $true; text = ''; protected = $false; busy = $false }
try {
    $data = [System.Windows.Forms.Clipboard]::GetDataObject()
    if ($data) {
        if ($data.GetDataPresent('ExcludeClipboardContentFromMonitorProcessing')) {
            $result.protected = $true
        }
        if ($data.GetDataPresent('CanIncludeInClipboardHistory')) {
            $flag = $data.GetData('CanIncludeInClipboardHistory')
            if ($flag -is [System.IO.MemoryStream]) {
                $bytes = $flag.ToArray()
                $flag = if ($bytes.Length -ge 4) { [BitConverter]::ToInt32($bytes, 0) } else { $null }
            }
            if ($null -ne $flag -and [int]$flag -eq 0) {
                $result.protected = $true
            }
        }
        if (-not $result.protected -and $data.GetDataPresent([System.Windows.Forms.DataFormats]::UnicodeText)) {
            $result.text = [string]$data.GetData([System.Windows.Forms.DataFormats]::UnicodeText)
        }
    }
} catch [System.Runtime.InteropServices.ExternalException] {
    $result = @{ ok = $false; busy = $true }
} catch {
    $result = @{ ok = $false; error = $_.Exception.Message }
}
Write-Output ($result | ConvertTo-Json -Compress)
