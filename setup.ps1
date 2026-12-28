# Sets up Edith on this computer. It looks first, says what it found, and asks before it downloads or installs anything.
#   powershell -ExecutionPolicy Bypass -File setup.ps1 -CheckOnly     only looks, changes nothing
#   powershell -ExecutionPolicy Bypass -File setup.ps1                looks, then asks step by step
# It turns on no speed setting (speed.ps1 does that) and neither screen nor Discord control (two boxes in Edith's window do that).
param([switch]$CheckOnly)
$ErrorActionPreference = 'Stop'

$source = 'hf.co/davidondrej/Qwen4-35B-A3B-Cloudroom-GGUF:Qwen4-35B-A3B-Cloudroom-2bit.gguf'
$parts = [ordered]@{   # what the model on the first laptop is made of, by checksum
  'the model'         = '449ec8a484c5573258aa71ec69fca20014fba5a476280ae67444d3ec4860f8db'
  'the vision part'   = 'db3ccef727493272bd338ca87a3e186caaf5fe442118de1c561f7e07ac15a70e'
  'the chat template' = 'd7d5c16b6b6cd77e43041ece7adcce670e9c34df54d20ab2aa408088f332a474'
}
$testedOllama = '0.40.26'
$needDisk = 35   # GB: the download is 25, plus room to work

if ($PSVersionTable.PSVersion.Major -ge 6 -and -not $IsWindows) {
  'Edith''s window, tools and installer only work on Windows. On Linux or a Mac you can run her model by itself:'
  "  ollama pull $source"
  '  ollama create edith -f model/Modelfile'
  '  ollama run edith'
  exit 2
}

function Show-Row($what, $found, $state, $note) { [pscustomobject]@{ State = $state; What = $what; Found = $found; Note = $note } }
$rows = @(); $stop = @(); $get = @()

# Windows
$os = Get-CimInstance Win32_OperatingSystem
$build = [int]$os.BuildNumber
$arm = $env:PROCESSOR_ARCHITECTURE -eq 'ARM64' -or $env:PROCESSOR_ARCHITEW6432 -eq 'ARM64'
if (-not [Environment]::Is64BitOperatingSystem -or $build -lt 19041) { $stop += 'Edith needs 64-bit Windows 10 (2004 or newer) or Windows 11.'; $rows += Show-Row 'Windows' "$($os.Caption) build $build" 'NO' 'too old' }
elseif ($arm) { $rows += Show-Row 'Windows' "$($os.Caption) on ARM" '?' 'never tested on an ARM processor' }
else { $rows += Show-Row 'Windows' "$($os.Caption) build $build" 'ok' '' }

# Processor and memory
$cpu = @(Get-CimInstance Win32_Processor)
$threads = ($cpu | Measure-Object NumberOfLogicalProcessors -Sum).Sum
Add-Type -Namespace EdithSetup -Name Cpu -MemberDefinition '[DllImport("kernel32.dll")] public static extern bool IsProcessorFeaturePresent(uint f);'
$avx2 = [EdithSetup.Cpu]::IsProcessorFeaturePresent(40)
$rows += Show-Row 'Processor' "$($cpu[0].Name.Trim()), $threads threads" $(if ($avx2) { 'ok' } else { '?' }) $(if ($avx2) { '' } else { 'no AVX2: she will be very slow without a graphics card' })
$ram = [math]::Round((Get-CimInstance Win32_ComputerSystem).TotalPhysicalMemory / 1GB)

# Graphics cards. Windows itself reports at most 4 GB, so ask NVIDIA's own tool first and the driver's entry after that.
$cards = @()
$smi = Get-Command nvidia-smi.exe -ErrorAction SilentlyContinue
if ($smi) { try { $cards += @(& $smi.Source --query-gpu=name,memory.total --format=csv,noheader,nounits | Where-Object { $_ -match ',\s*\d+\s*$' } | ForEach-Object { $x = $_ -split ',\s*'; [pscustomobject]@{ Name = $x[0]; GB = [math]::Round([double]$x[-1] / 1024, 1) } }) } catch { } }
$class = 'HKLM:\SYSTEM\CurrentControlSet\Control\Class\{4d36e968-e325-11ce-bfc1-08002be10318}'
foreach ($k in Get-ChildItem $class -ErrorAction SilentlyContinue) {
  $p = Get-ItemProperty $k.PSPath -ErrorAction SilentlyContinue
  $size = $p.'HardwareInformation.qwMemorySize'
  if ($size -and $p.DriverDesc -and -not ($cards.Name -contains $p.DriverDesc) -and -not ($smi -and $p.DriverDesc -match 'NVIDIA')) { $cards += [pscustomobject]@{ Name = $p.DriverDesc; GB = [math]::Round([double]$size / 1GB, 1) } }
}
$vram = [double]($cards | Where-Object { $_.GB -ge 4 } | Measure-Object GB -Sum).Sum
$cardText = if ($cards) { ($cards | ForEach-Object { "$($_.Name) $($_.GB) GB" }) -join ', ' } else { @(Get-CimInstance Win32_VideoController | ForEach-Object Name) -join ', ' }
$rows += Show-Row 'Graphics' $cardText $(if ($vram) { 'ok' } else { '-' }) $(if ($vram) { 'Ollama uses it by itself if it supports it' } else { 'no memory of its own found, so the processor does the work' })

# She takes about 24 GB while loaded. The laptop she comes from has 32 GB (Windows shows 31) and no graphics card.
$fits = if ($vram -ge 28) { 'ok|should fit on the graphics card (not tested)' }
  elseif ($ram -ge 31) { 'ok|at least as much as the laptop she was made on; close other big programs' }
  elseif ($ram -ge 15 -and $ram + $vram -ge 36) { '?|too little by itself; Ollama can share her out over memory and graphics card (not tested)' }
  else { 'NO|not enough: she needs about 24 GB for herself' }
$fitState, $fitNote = $fits -split '\|', 2
$rows += Show-Row 'Memory' "$ram GB" $fitState $fitNote

# Room on the disk that holds Ollama's models
$models = @($env:OLLAMA_MODELS, [Environment]::GetEnvironmentVariable('OLLAMA_MODELS', 'User'), [Environment]::GetEnvironmentVariable('OLLAMA_MODELS', 'Machine'), "$env:USERPROFILE\.ollama\models") | Where-Object { $_ } | Select-Object -First 1
$drive = [IO.DriveInfo]::new([IO.Path]::GetPathRoot($models))
$free = [math]::Round($drive.AvailableFreeSpace / 1GB)
function Test-Part($sum) { Test-Path "$models\blobs\sha256-$sum" }
$here = (Test-Part $parts['the model']) -and (Test-Part $parts['the vision part'])
$rows += Show-Row 'Free disk space' "$free GB on $($drive.Name)" $(if ($here -or $free -ge $needDisk) { 'ok' } else { 'NO' }) $(if ($here) { 'her model is already here' } else { "$needDisk GB needed" })
if (-not $here -and $free -lt $needDisk) { $stop += "Free up $($needDisk - $free) GB on $($drive.Name), or set OLLAMA_MODELS to a folder on a bigger disk." }

# Programs she needs
$codeFolder = @("$env:LOCALAPPDATA\Programs\Microsoft VS Code", "$env:ProgramFiles\Microsoft VS Code") | Where-Object { Test-Path "$_\Code.exe" } | Select-Object -First 1
$rows += Show-Row 'VS Code' $(if ($codeFolder) { 'found' } else { 'missing' }) $(if ($codeFolder) { 'ok' } else { 'NO' }) 'her program runs on the engine inside it'
if (-not $codeFolder) { $get += 'winget install --id Microsoft.VisualStudioCode -e' }
$edge = @(${env:ProgramFiles(x86)}, $env:ProgramFiles) | Where-Object { $_ -and (Test-Path "$_\Microsoft\Edge\Application\msedge.exe") } | Select-Object -First 1
$rows += Show-Row 'Microsoft Edge' $(if ($edge) { 'found' } else { 'missing' }) $(if ($edge) { 'ok' } else { 'NO' }) 'shows her window and her own browser'
if (-not $edge) { $get += 'winget install --id Microsoft.Edge -e' }
$python = @(Get-ChildItem "$env:LOCALAPPDATA\Programs\Python" -Directory -ErrorAction SilentlyContinue) + @(Get-ChildItem $env:ProgramFiles -Directory -Filter 'Python3*' -ErrorAction SilentlyContinue) | Where-Object { Test-Path "$($_.FullName)\pythonw.exe" } | Select-Object -First 1 -ExpandProperty FullName
if (-not $python) { $python = Get-Command pythonw.exe -All -ErrorAction SilentlyContinue | Where-Object { $_.Source -notlike '*\WindowsApps\*' } | Select-Object -First 1 -ExpandProperty Source }
$rows += Show-Row 'Python 3' $(if ($python) { 'found' } else { 'missing' }) $(if ($python) { 'ok' } else { 'NO' }) 'opens her window; she also runs scripts with it'
if (-not $python) { $get += 'winget install --id Python.Python.3.12 -e' }
$ollama = Get-Command ollama.exe -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty Source
if (-not $ollama -and (Test-Path "$env:LOCALAPPDATA\Programs\Ollama\ollama.exe")) { $ollama = "$env:LOCALAPPDATA\Programs\Ollama\ollama.exe" }
$version = ''
if ($ollama) {
  try { $version = (Invoke-RestMethod 'http://127.0.0.1:11434/api/version' -TimeoutSec 3).version } catch { }
  if (-not $version) { $ErrorActionPreference = 'Continue'; if ("$(& $ollama --version 2>$null)" -match '\d+\.\d+\.\d+') { $version = $Matches[0] }; $ErrorActionPreference = 'Stop' }
  if (-not $version) { $version = 'unknown version' }
}
$rows += Show-Row 'Ollama' $(if ($ollama) { $version } else { 'missing' }) $(if (-not $ollama) { 'NO' } elseif ($version -like "$testedOllama*") { 'ok' } else { '?' }) "only $testedOllama was tested"
if (-not $ollama) { $get += "Ollama ${testedOllama}: https://github.com/ollama/ollama/releases/tag/v$testedOllama (OllamaSetup.exe, 2.1 GB)" }

$rows | Format-Table State, What, Found, Note -AutoSize -Wrap | Out-String -Width 160 | Write-Host
if ($get) { 'Get these first, then run this again:'; $get | ForEach-Object { "  $_" }; '' }
if ($stop) { $stop | ForEach-Object { "Not possible yet: $_" }; '' }
if ($CheckOnly) { 'Only looked. Nothing was changed.'; exit $(if ($get -or $stop -or $fitState -eq 'NO') { 1 } else { 0 }) }
if ($get -or $stop) { exit 1 }

function Read-Yes($question) { (Read-Host "$question [y/n]") -match '^\s*y' }
if ($fitState -eq 'NO' -and -not (Read-Yes 'This computer does not have enough memory for her. She will probably not start, or be painfully slow. Go on anyway?')) { 'Stopped. Nothing was changed.'; exit 1 }

# Ollama has to answer before it can fetch anything
function Test-Ollama { try { (Invoke-RestMethod 'http://127.0.0.1:11434/api/version' -TimeoutSec 3).version } catch { $null } }
if (-not (Test-Ollama)) {
  'Starting Ollama...'
  $app = Join-Path (Split-Path $ollama) 'ollama app.exe'
  if (Test-Path $app) { Start-Process $app } else { Start-Process $ollama -ArgumentList 'serve' -WindowStyle Hidden }
  for ($i = 0; $i -lt 60 -and -not (Test-Ollama); $i++) { Start-Sleep -Milliseconds 500 }
  if (-not (Test-Ollama)) { 'Ollama does not answer. Open the Ollama app and run this again.'; exit 1 }
}

$ErrorActionPreference = 'Continue'   # Ollama and VS Code write ordinary messages where Windows expects errors
if (-not $here) {
  "Her model is not here yet. It is a 25 GB download from Hugging Face: $source"
  '(An "uncensored" community version of Qwen4 35B-A3B, Apache 2.0. It refuses less than usual models, which matters if several people use this computer.)'
  if (-not (Read-Yes 'Download it now?')) { 'Stopped. Nothing was changed.'; exit 1 }
  & $ollama pull $source
  if ($LASTEXITCODE) { 'The download did not finish. Run this again: it goes on where it stopped.'; exit 1 }
}
if ((& $ollama list) -match '^edith(:latest)?\s') { if (-not (Read-Yes 'Ollama already has a model called edith. Replace its settings with the ones from this repo?')) { $keep = $true } }
if (-not $keep) { & $ollama create edith -f "$PSScriptRoot\model\Modelfile"; if ($LASTEXITCODE) { 'Ollama could not make the model "edith".'; exit 1 } }

$manifest = Get-ChildItem $models -Directory -Filter 'manifests*' | ForEach-Object { Get-ChildItem $_.FullName -Recurse -File } | Where-Object { $_.FullName -match '[\\/]library[\\/]edith[\\/]latest$' } | Sort-Object LastWriteTime -Descending | Select-Object -First 1
$made = if ($manifest) { Get-Content $manifest.FullName -Raw } else { '' }
foreach ($what in $parts.Keys) { if ($made -match $parts[$what]) { "Same as on the first laptop: $what" } else { "DIFFERENT from the first laptop: $what. The download may have been updated since. She can still work, but this mix was not tested." } }

if (-not (Read-Yes 'Install Edith now? (Start menu, desktop icon, Ctrl+Alt+J, and the VS Code panel, for your account only)')) { 'Stopped before installing. The model is ready.'; exit 0 }
& "$PSScriptRoot\edith-vscode\install.ps1"
@'

Done. Open Edith from the desktop icon. The first start takes a few minutes, because she reads her instructions.

Off until someone turns them on, in her window at the bottom:
  Use my screen    she sees the open windows and uses the mouse and keyboard
  Use Discord      she uses Discord as whoever is signed in
These count for everyone who uses this Windows account. So do her chats and "About me".

Speed settings are off too. "speed.ps1" shows them. They were measured on one laptop and may not help here.
Without a big graphics card, try "speed.ps1 -FastWake on" first: without it, each start and each new chat can take minutes.
'@
