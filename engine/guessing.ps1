# Turns Edith's guessing ahead on or off. Usage: guessing.ps1 on | guessing.ps1 off
# She looks back for the last 12 words in the text so far and, if they were there before, guesses up to 6 words that came after them. More than 6 can change the text slightly.
# It only writes or removes one settings file that Ollama's engine reads when it starts, and restarts Ollama.
param([Parameter(Mandatory)][ValidateSet('on','off')]$To)
$ErrorActionPreference='Stop'
$dir="$env:LOCALAPPDATA\Programs\Ollama"; $cfgDir="$env:APPDATA\llama"; $cfg="$cfgDir\config.ini"; $mark='; written by Edith guessing.ps1'
if((Test-Path $cfg) -and (Get-Content $cfg -TotalCount 1) -ne $mark){ throw "$cfg was not written by this script; nothing was changed." }
if($To -eq 'on'){
  New-Item -ItemType Directory -Force $cfgDir | Out-Null
  $text=@($mark,'[*]','spec-type = ngram-mod','spec-ngram-mod-n-match = 12','spec-ngram-mod-n-min = 3','spec-ngram-mod-n-max = 6') -join "`n"
  [IO.File]::WriteAllText($cfg,"$text`n",(New-Object Text.UTF8Encoding $false))
} elseif(Test-Path $cfg){ Remove-Item $cfg -Confirm:$false }
$ids=@(Get-CimInstance Win32_Process | ? { $_.ExecutablePath -like "$dir\*" } | % ProcessId)   # only programs from Ollama's own folder
foreach($i in $ids){ Stop-Process -Id $i -Force -Confirm:$false -ErrorAction SilentlyContinue }
for($k=0;$k -lt 40 -and (Get-CimInstance Win32_Process | ? { $_.ExecutablePath -like "$dir\*" });$k++){ Start-Sleep -Milliseconds 250 }
explorer.exe "$dir\ollama app.exe"
$v=$null; for($k=0;$k -lt 60;$k++){ try{ $v=(Invoke-RestMethod http://127.0.0.1:11434/api/version -TimeoutSec 2).version; break }catch{ Start-Sleep -Milliseconds 500 } }
"Guessing is $To. Ollama $v is $(if($v){'running'}else{'NOT answering yet'})."
