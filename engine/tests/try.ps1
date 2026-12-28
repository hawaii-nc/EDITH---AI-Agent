# Tries several server settings one after the other. try.ps1 <tokens> <questions> <"name|dll|settings"> ...
# -Lab: a work folder with the dlls, ask.py from this folder, and in "server" a copy of Ollama's lib\ollama. -Python: a python with numpy.
param($Tokens,$Questions,[string[]]$Sets,$Repeat=1,$Lab=$env:EDITH_LAB,$Python='python')
if(-not $Lab){ throw 'Give the work folder with -Lab.' }
$np=$Python; $b="$env:USERPROFILE\.ollama\models\blobs"
Get-ChildItem env: | ? { $_.Name -like 'LLAMA_ARG_*' } | % { Remove-Item "env:$($_.Name)" }
$env:LLAMA_ARG_CTX_CHECKPOINTS='4'; $env:LLAMA_ARG_CACHE_RAM='450'
$helper="$lab\edith-helper.gguf"
foreach($x in $Sets){
  $n,$dll,$set=$x -split '\|'; Copy-Item "$lab\$dll" "$lab\server\ggml-cpu-alderlake.dll" -Force
  $arg="--model `"$b\sha256-449ec8a484c5573258aa71ec69fca20014fba5a476280ae67444d3ec4860f8db`" --port 18431 --host 127.0.0.1 --no-webui --offline -c 32768 -np 1 --log-verbosity 4 --load-mode none --flash-attn auto -b 1024 -ub 1024 "+$set.Replace('HELPER',"--spec-draft-model `"$helper`"")
  $p=Start-Process "$lab\server\llama-server.exe" -ArgumentList $arg -RedirectStandardError "$lab\log-$n.txt" -RedirectStandardOutput "$lab\out-$n.txt" -WindowStyle Hidden -PassThru
  try { & $np "$lab\ask.py" $Tokens $Questions @(1..$Repeat | % { $n }) } finally { Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue; $p.WaitForExit() }
  Select-String "$lab\log-$n.txt" -Pattern 'statistics|draft acceptance' | select -Last 2 | % { '    '+$_.Line.Trim() }
}
