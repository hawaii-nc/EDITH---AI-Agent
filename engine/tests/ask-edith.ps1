# Asks Edith the same short question three times with fixed settings and reports her writing speed. Usage: ask-edith.ps1 <name for the result file>
param($Name)
$body=@{model='edith';stream=$false;think=$false;messages=@(@{role='user';content='Write a Python function that computes the wheel speeds of a six-wheel skid-steer rover from forward speed and turn rate, with speed limits. Then explain it briefly.'});options=@{temperature=0;seed=1;num_predict=160}} | ConvertTo-Json -Depth 6
$all=foreach($k in 1..3){ $r=Invoke-RestMethod http://127.0.0.1:11434/api/chat -Method Post -Body ([Text.Encoding]::UTF8.GetBytes($body)) -ContentType 'application/json' -TimeoutSec 540
  $x=[pscustomobject]@{load=[math]::Round($r.load_duration/1e9,1);read=$r.prompt_eval_count;readSec=[math]::Round($r.prompt_eval_duration/1e9,1);wrote=$r.eval_count;perSec=[math]::Round($r.eval_count/($r.eval_duration/1e9),2);text=$r.message.content}
  Write-Host "answer ${k}: load $($x.load) s, read $($x.read) in $($x.readSec) s, wrote $($x.wrote) at $($x.perSec) words/s"; $x }
[IO.File]::WriteAllText("$PSScriptRoot\answer-$Name.json",(ConvertTo-Json @($all)),(New-Object Text.UTF8Encoding $false))