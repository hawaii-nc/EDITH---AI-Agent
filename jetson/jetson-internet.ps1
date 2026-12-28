# Shares this laptop's internet with the Jetson over the USB cable, for as long as this window stays open.
#   -Setup   also sets the Jetson's clock and turns on all 8 processor cores (30 W mode). Asks for your Jetson password.
# Closing it (Ctrl+C) turns sharing off again. Nothing is changed on this laptop.
param([switch]$Setup)
function Get-Jetson {
  $a = Get-NetAdapter | Where-Object { $_.InterfaceDescription -match 'UsbNcm|Remote NDIS' -and $_.Status -eq 'Up' }
  foreach ($x in $a) { $o = '-o', 'ConnectTimeout=5', '-o', 'HostKeyAlias=192.168.55.1', '-o', "HostName=fe80::1%%$($x.ifIndex)"; if ((& ssh @o -o BatchMode=yes jetson 'echo yes' 2>$null) -eq 'yes') { return $o } }
}
$o = Get-Jetson
if (-not $o) { Write-Host 'The Jetson is not connected. Check the USB cable, then run this again.' -ForegroundColor Yellow; exit 1 }

if ($Setup) {
  Write-Host "`nType your Jetson password. Nothing shows while you type; that is normal.`n" -ForegroundColor Cyan
  $now = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds() + 6
  & ssh @o -t jetson "sudo sh -c 'date -s @$now > /dev/null; hwclock -w; nvpmodel -m 3; sleep 1; echo; date; echo cores in use: `$(nproc)'"
  if ($LASTEXITCODE -ne 0) { Write-Host 'That did not work. Check the password and run this again.' -ForegroundColor Yellow; exit 1 }
}

# The desktop's proxy setting is what Firefox on the Jetson follows. It goes back to what it was ("auto") when this closes.
$desk = 'export DBUS_SESSION_BUS_ADDRESS=unix:path=/run/user/$(id -u)/bus; gsettings set org.gnome.system.proxy'
& ssh @o jetson "$desk.socks host 127.0.0.1; $desk.socks port 1080; $desk mode manual" 2>$null
try {
  Write-Host "`nThe Jetson is online through this laptop. Keep this window open.`n" -ForegroundColor Green
  while ($true) {
    & ssh @o -N -o BatchMode=yes -o ExitOnForwardFailure=yes -o ServerAliveInterval=10 -o ServerAliveCountMax=3 -R 127.0.0.1:1080 jetson
    Write-Host "$(Get-Date -Format HH:mm:ss) The connection dropped. Trying again..." -ForegroundColor Yellow
    do { Start-Sleep 4; $o = Get-Jetson } until ($o); Write-Host "$(Get-Date -Format HH:mm:ss) Back online." -ForegroundColor Green
  }
} finally { if ($o) { & ssh @o -o BatchMode=yes jetson "$desk mode auto" 2>$null } }
