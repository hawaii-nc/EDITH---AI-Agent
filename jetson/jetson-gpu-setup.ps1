# One time: sets the Jetson's clock and 8 cores, and installs NVIDIA's build tools on it through this laptop's internet.
# Asks for your Jetson password. What it runs there is gpu-setup.sh, next to this file.
$a = Get-NetAdapter | Where-Object { $_.InterfaceDescription -match 'UsbNcm|Remote NDIS' -and $_.Status -eq 'Up' }; $o = $null
foreach ($x in $a) { $try = '-o', 'ConnectTimeout=5', '-o', 'HostKeyAlias=192.168.55.1', '-o', "HostName=fe80::1%%$($x.ifIndex)"; if ((& ssh @try -o BatchMode=yes jetson 'echo yes' 2>$null) -eq 'yes') { $o = $try; break } }
if (-not $o) { Write-Host 'The Jetson is not connected. Check the USB cable, then run this again.' -ForegroundColor Yellow; exit 1 }
& scp @o -q "$PSScriptRoot\gpu-setup.sh" 'jetson:edith/gpu-setup.sh'
if ($LASTEXITCODE -ne 0) { Write-Host 'The setup file could not be copied. Run this again.' -ForegroundColor Yellow; exit 1 }
Write-Host "`nType your Jetson password. Nothing shows while you type; that is normal." -ForegroundColor Cyan
Write-Host "It then downloads about 0.5 GB. Leave this window open and the cable in.`n"
$now = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds() + 6
& ssh @o -t -o ExitOnForwardFailure=yes -o ServerAliveInterval=10 -R 127.0.0.1:1081 jetson "sudo bash ~/edith/gpu-setup.sh $now"
if ($LASTEXITCODE -eq 0) { Write-Host "`nDone. Tell Claude it worked." -ForegroundColor Green } else { Write-Host "`nIt did not finish. Tell Claude what it says above." -ForegroundColor Yellow }
