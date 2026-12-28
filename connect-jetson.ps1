# Lets this laptop log in to the Jetson without a password from now on.
# It makes a key pair on this laptop and adds the public half to your account on the Jetson.
# To undo it: delete the "edith-laptop" line in ~/.ssh/authorized_keys on the Jetson, and edith_jetson* in .ssh here.
param([string]$User)
$dir = "$env:USERPROFILE\.ssh"; $key = "$dir\edith_jetson"; $config = "$dir\config"; $address = '192.168.55.1'
if (-not (Test-Path $dir)) { New-Item -ItemType Directory $dir | Out-Null }

if (-not $User) { $User = Read-Host 'Your username on the Jetson (the name you log in with)' }
$user = $User.Trim()
if ($user -notmatch '^[a-z_][a-z0-9_-]{0,31}$') { Write-Host 'That is not a Linux username. It is lowercase, with no spaces. Run this again.' -ForegroundColor Yellow; exit 1 }

if (-not (Test-Path $key)) { & ssh-keygen -q -t ed25519 -f $key -N '""' -C 'edith-laptop' }
if (-not (Test-Path "$key.pub")) { Write-Host 'The key could not be made.' -ForegroundColor Red; exit 1 }

# Is it there? A dropped cable used to look like the script had frozen.
function Test-Jetson { $c = New-Object Net.Sockets.TcpClient; try { $a = $c.BeginConnect($address, 22, $null, $null); return ($a.AsyncWaitHandle.WaitOne(2000) -and $c.Connected) } catch { return $false } finally { $c.Close() } }
if (-not (Test-Jetson)) { Write-Host "`nThe Jetson is not connected. Waiting for it: reseat the USB-C plug or flip it over (Ctrl+C to stop)..." -ForegroundColor Yellow; $until = (Get-Date).AddMinutes(10); while (-not (Test-Jetson)) { if ((Get-Date) -gt $until) { Write-Host 'Still nothing after 10 minutes. Run this again later.'; exit 1 }; Start-Sleep 2 } }
Write-Host 'The Jetson is connected.' -ForegroundColor Green

Write-Host "`nNow type your Jetson password. Nothing shows while you type; that is normal.`n" -ForegroundColor Cyan
$line = (Get-Content "$key.pub" -TotalCount 1).Trim()
$remote = "umask 077; mkdir -p ~/.ssh; touch ~/.ssh/authorized_keys; grep -qF '$line' ~/.ssh/authorized_keys || echo '$line' >> ~/.ssh/authorized_keys"
& ssh -o StrictHostKeyChecking=accept-new -o PubkeyAuthentication=no -o ConnectTimeout=8 -o ServerAliveInterval=5 -o ServerAliveCountMax=2 "$user@$address" $remote
if ($LASTEXITCODE -ne 0) { Write-Host "`nThat did not work. Check the username and password, then run this again." -ForegroundColor Yellow; exit 1 }

if (-not ((Test-Path $config) -and (Select-String -Path $config -Pattern '^Host jetson$' -Quiet))) {
  $entry = "`nHost jetson`n  HostName $address`n  User $user`n  IdentityFile ~/.ssh/edith_jetson`n  IdentitiesOnly yes`n  ConnectTimeout 8`n  ServerAliveInterval 5`n  ServerAliveCountMax 3`n"
  [IO.File]::AppendAllText($config, $entry)
}
& ssh -o BatchMode=yes jetson 'echo "Connected to $(hostname) as $(whoami)."'
if ($LASTEXITCODE -eq 0) { Write-Host 'Done. Tell Claude it worked.' -ForegroundColor Green } else { Write-Host 'The password worked but the key did not. Tell Claude.' -ForegroundColor Yellow }
