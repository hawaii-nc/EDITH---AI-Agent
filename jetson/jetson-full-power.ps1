# Gives the Jetson its full power. Asks for your Jetson password. What it runs there is full-power.sh, next to this file.
#   -Off   goes back to the 30 W mode
param([switch]$Off)
$a = Get-NetAdapter | Where-Object { $_.InterfaceDescription -match 'UsbNcm|Remote NDIS' -and $_.Status -eq 'Up' }; $o = $null
foreach ($x in $a) { $try = '-o', 'ConnectTimeout=5', '-o', 'HostKeyAlias=192.168.55.1', '-o', "HostName=fe80::1%%$($x.ifIndex)"; if ((& ssh @try -o BatchMode=yes jetson 'echo yes' 2>$null) -eq 'yes') { $o = $try; break } }
if (-not $o) { Write-Host 'The Jetson is not connected. Check the USB cable, then run this again.' -ForegroundColor Yellow; exit 1 }
& scp @o -q "$PSScriptRoot\full-power.sh" 'jetson:edith/full-power.sh'
if ($LASTEXITCODE -ne 0) { Write-Host 'The file could not be copied. Run this again.' -ForegroundColor Yellow; exit 1 }
Write-Host "`nType your Jetson password. Nothing shows while you type; that is normal.`n" -ForegroundColor Cyan
$to = if ($Off) { 'off' } else { 'on' }
& ssh @o -t jetson "sudo bash ~/edith/full-power.sh $to"
if ($LASTEXITCODE -eq 0) { Write-Host "`nDone." -ForegroundColor Green } else { Write-Host "`nIt did not work. Tell Claude what it says above." -ForegroundColor Yellow }
