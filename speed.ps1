# Edith's optional speed settings. All are off until you turn them on here. They were measured on one laptop (Intel Core Ultra 7 165U, 32 GB,
# no graphics card), so on another computer try one at a time and keep it only if she really gets faster.
#   speed.ps1                      shows what is on
#   speed.ps1 -Threads most        all processor threads but two      (also: a number, or "auto" to let Ollama decide)
#   speed.ps1 -FastWake on|off     Ollama keeps what she has read on disk (up to 3 GB), so she wakes in seconds
#   speed.ps1 -Prepare             reads her instructions now, so the next start is quick (needs -FastWake on and an Ollama restart)
#   speed.ps1 -Guessing on|off     guesses repeated text ahead; helps when she changes files. Restarts Ollama
#   speed.ps1 -Engine new|original the faster engine file; only for Ollama 0.40.26 on some Intel processors, and you build it first. Restarts Ollama
param([ValidatePattern('^(auto|most|\d{1,3})$')][string]$Threads, [ValidateSet('on', 'off')][string]$FastWake, [ValidateSet('on', 'off')][string]$Guessing, [ValidateSet('new', 'original')][string]$Engine, [switch]$Prepare)
$ErrorActionPreference = 'Stop'
$edith = Join-Path $env:USERPROFILE '.edith'; $file = Join-Path $edith 'speed.json'; $cache = Join-Path $edith 'cache'
$wake = [ordered]@{ LLAMA_ARG_CACHE_DISK = $cache; LLAMA_ARG_CACHE_DISK_MAX_SIZE = '3000'; LLAMA_ARG_CACHE_RAM = '450'; LLAMA_ARG_CTX_CHECKPOINTS = '4' }

if ($Threads) {
  New-Item -ItemType Directory -Force $edith | Out-Null
  if ($Threads -eq 'auto') { if (Test-Path $file) { Remove-Item -LiteralPath $file -Confirm:$false } }
  else { [IO.File]::WriteAllText($file, $(if ($Threads -eq 'most') { '{"threads":"most"}' } elseif ([int]$Threads -lt 1) { throw 'Give at least 1 thread.' } else { "{`"threads`":$([int]$Threads)}" }), (New-Object Text.UTF8Encoding $false)) }
  "Threads: $Threads. It counts from her next message."
}

if ($FastWake -eq 'on') {
  New-Item -ItemType Directory -Force $cache | Out-Null
  foreach ($name in $wake.Keys) {
    $now = [Environment]::GetEnvironmentVariable($name, 'User')
    if ($now -and $now -ne $wake[$name]) { "Kept your own setting: $name = $now"; continue }
    [Environment]::SetEnvironmentVariable($name, $wake[$name], 'User')
  }
  'Fast wake-up is on. Quit Ollama (its icon near the clock) and open it again, then run: speed.ps1 -Prepare'
  'What she reads, chats included, is then also kept in .edith\cache, readable by anyone who uses this Windows account.'
}
elseif ($FastWake -eq 'off') {
  foreach ($name in $wake.Keys) { if ([Environment]::GetEnvironmentVariable($name, 'User') -eq $wake[$name]) { [Environment]::SetEnvironmentVariable($name, $null, 'User') } }
  "Fast wake-up is off after Ollama restarts. What was kept is still in $cache; delete that folder once Ollama has restarted."
}

if ($Guessing) { & "$PSScriptRoot\engine\guessing.ps1" $Guessing }

if ($Engine) {
  if ($Engine -eq 'new') {
    # Ollama picks the engine file for the processor by itself. Only this one can be replaced by the faster file.
    $picked = Get-ChildItem "$env:LOCALAPPDATA\Ollama" -Filter 'server*.log' -ErrorAction SilentlyContinue | Sort-Object LastWriteTime -Descending | Select-String -Pattern 'ggml-cpu-\w+\.dll' | Select-Object -First 1
    if (-not $picked) { throw 'Ollama has not loaded a model yet, so it is not known which engine file this processor uses. Ask Edith something, then try again. Nothing was changed.' }
    if ($picked.Matches[0].Value -ne 'ggml-cpu-alderlake.dll') { throw "On this processor Ollama uses $($picked.Matches[0].Value). The faster engine only replaces ggml-cpu-alderlake.dll, so it cannot help here. Nothing was changed." }
  }
  & "$PSScriptRoot\engine\swap.ps1" $Engine
}

if ($Prepare) {
  if (-not (Test-Path $cache)) { throw 'Turn fast wake-up on first: speed.ps1 -FastWake on' }
  if (-not (Test-Path "$edith\app\prepare.js")) { throw 'Edith is not installed yet. Run setup.ps1 first.' }
  $code = @("$env:LOCALAPPDATA\Programs\Microsoft VS Code\Code.exe", "$env:ProgramFiles\Microsoft VS Code\Code.exe") | Where-Object { Test-Path $_ } | Select-Object -First 1
  if (-not $code) { throw 'VS Code was not found.' }
  $env:ELECTRON_RUN_AS_NODE = '1'
  try { & $code "$edith\app\prepare.js" | Out-Host } finally { Remove-Item env:ELECTRON_RUN_AS_NODE }
}

if (-not $PSBoundParameters.Count) {
  $t = if (Test-Path $file) { (Get-Content $file -Raw | ConvertFrom-Json).threads } else { 'auto (Ollama decides)' }
  $config = "$env:APPDATA\llama\config.ini"; $dll = "$env:LOCALAPPDATA\Programs\Ollama\lib\ollama\ggml-cpu-alderlake.dll"
  $original = 'FCE0048DD0503F72FA45C255098300038BB086F0C5A85B3182E4BB985A18F41F'   # Ollama 0.40.26
  "Threads:       $t"
  "Fast wake-up:  $(if ([Environment]::GetEnvironmentVariable('LLAMA_ARG_CACHE_DISK', 'User')) { 'on' } else { 'off' })"
  "Guessing:      $(if ((Test-Path $config) -and (Get-Content $config -TotalCount 1) -like '; written by Edith*') { 'on' } else { 'off' })"
  "Engine:        $(if (-not (Test-Path $dll)) { 'Ollama was not found' } elseif ((Get-FileHash $dll).Hash -eq $original) { 'original, from Ollama 0.40.26' } elseif (Test-Path "$dll.original") { 'changed (the original is kept beside it)' } else { 'from another Ollama version; the faster engine does not fit it' })"
  'The top of speed.ps1 says how to change these.'
}
