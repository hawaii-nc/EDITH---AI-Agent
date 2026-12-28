# Puts Edith's faster engine file into Ollama, or the original back. Usage: swap.ps1 new | swap.ps1 original
param([Parameter(Mandatory)][ValidateSet('new','original')]$To)
$ErrorActionPreference='Stop'
$dir="$env:LOCALAPPDATA\Programs\Ollama"; $f="$dir\lib\ollama\ggml-cpu-alderlake.dll"; $keep="$f.original"; $mine="$PSScriptRoot\edith-engine.dll"
$known='FCE0048DD0503F72FA45C255098300038BB086F0C5A85B3182E4BB985A18F41F'   # Ollama 0.40.26
if(-not (Test-Path $f)){ throw "$f is not there. Is Ollama installed for this user?" }
if(-not (Test-Path $mine)){ throw 'edith-engine.dll is not here. It is not in the repo: it has to be built first, see "READ ME.md". Nothing was changed.' }
$now=(Get-FileHash $f).Hash; $new=(Get-FileHash $mine).Hash
if($To -eq 'new' -and $now -eq $new){ 'The new engine is already in place.'; return }
$mineBefore='B6C37F2A80241A03FDF5EB2FAD77F3CD6A17DEC492C1B2385D2C0FCADECB9BA4'   # my first engine file, may be replaced directly
$upgrade=$now -eq $mineBefore -and (Test-Path $keep) -and (Get-FileHash $keep).Hash -eq $known
if($To -eq 'new' -and $now -ne $known -and -not $upgrade){ throw 'Ollama has a different version now. The new engine must be rebuilt for it first; nothing was changed.' }
if($To -eq 'original' -and $now -ne $new -and -not $upgrade){ "The new engine is not in place; nothing was changed."; return }
if($To -eq 'original' -and (Get-FileHash $keep).Hash -ne $known){ throw 'The saved original is damaged; nothing was changed.' }
if($To -eq 'new' -and -not $upgrade){ Copy-Item $f $keep -Force; if((Get-FileHash $keep).Hash -ne $known){ throw 'Saving the original failed; nothing was changed.' } }
$ids=@(Get-CimInstance Win32_Process | ? { $_.ExecutablePath -like "$dir\*" } | % ProcessId)   # only programs from Ollama's own folder
foreach($i in $ids){ Stop-Process -Id $i -Force -Confirm:$false -ErrorAction SilentlyContinue }
for($k=0;$k -lt 40 -and (Get-CimInstance Win32_Process | ? { $_.ExecutablePath -like "$dir\*" });$k++){ Start-Sleep -Milliseconds 250 }
# the old engine needs a few seconds to let go of the file
$free=$false; for($k=0;$k -lt 120 -and -not $free;$k++){ try{ $h=[IO.File]::Open($f,'Open','ReadWrite','None'); $h.Close(); $free=$true }catch{ Start-Sleep -Milliseconds 500 } }
if($free){
  try { $from=if($To -eq 'new'){$mine}else{$keep}; Copy-Item $from $f -Force; if((Get-FileHash $f).Hash -ne (Get-FileHash $from).Hash){ throw 'The copy is not right.' } }
  catch { "Swap failed, putting the original back: $_"; Copy-Item $keep $f -Force -ErrorAction Continue }
} else { 'The file stayed in use; nothing was changed.' }
explorer.exe "$dir\ollama app.exe"
for($k=0;$k -lt 60;$k++){ try{ $v=(Invoke-RestMethod http://127.0.0.1:11434/api/version -TimeoutSec 2).version; break }catch{ Start-Sleep -Milliseconds 500 } }
"In place: $(if((Get-FileHash $f).Hash -eq $new){'new engine'}else{'original engine'}). Ollama $v is $(if($v){'running'}else{'NOT answering yet'})."