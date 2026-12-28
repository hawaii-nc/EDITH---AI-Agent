# Builds only the math file of the engine (ggml-cpu, for this processor) from a source folder. Usage: make.ps1 <source folder> <new dll> -Llvm <llvm-mingw folder>
# The llvm-mingw folder can also be set once: $env:LLVM_MINGW. The steps before this one are in "READ ME.md".
param($Src,$Out,[string[]]$More=@(),$Llvm=$env:LLVM_MINGW)
if(-not $Llvm -or -not (Test-Path "$Llvm\bin\clang.exe")){ throw 'Give the folder of llvm-mingw with -Llvm. It must have bin\clang.exe in it.' }
$bin="$Llvm\bin"; $c="$Src\ggml\src\ggml-cpu"; $obj="$Out.obj"; New-Item -ItemType Directory -Force $obj | Out-Null
$ol="$env:LOCALAPPDATA\Programs\Ollama\lib\ollama"
$flags=$More+'-O3','-DNDEBUG','-march=x86-64','-msse4.2','-mavx','-mf16c','-mfma','-mbmi2','-mavx2','-mavxvnni',$(if($Src -notmatch 'original'){'-mgfni'}else{'-mavxvnni'}),'-fopenmp','-w','-D_WIN32_WINNT=0x0A00','-DGGML_BACKEND_BUILD','-DGGML_BACKEND_SHARED','-DGGML_BACKEND_DL','-DGGML_SHARED','-DGGML_SCHED_MAX_COPIES=4','-DGGML_USE_OPENMP','-DGGML_USE_LLAMAFILE','-DGGML_USE_CPU_REPACK','-DGGML_SSE42','-DGGML_AVX','-DGGML_F16C','-DGGML_FMA','-DGGML_BMI2','-DGGML_AVX2','-DGGML_AVX_VNNI','-DGGML_VERSION="x"','-DGGML_COMMIT="x"',"-I$Src\ggml\include","-I$Src\ggml\src","-I$c"
$files=Get-ChildItem $c -Recurse -File -Include *.c,*.cpp | ? { $_.FullName -notmatch 'arch\\(arm|loongarch|powerpc|riscv|s390|wasm)|kleidiai|spacemit' }
$jobs=foreach($f in $files){ $o="$obj\$($f.FullName.Substring($c.Length+1).Replace('\','_')).o"
  if((Test-Path $o) -and (Get-Item $o).LastWriteTime -gt $f.LastWriteTime -and -not (Get-ChildItem $c -Recurse -Include *.h | ? { $_.LastWriteTime -gt (Get-Item $o).LastWriteTime })){ continue }
  $exe=if($f.Extension -eq '.c'){"$bin\clang.exe"}else{"$bin\clang++.exe"}; $std=if($f.Extension -eq '.c'){'-std=c11'}else{'-std=c++17'}
  $p=Start-Process $exe -ArgumentList (@($flags | % { if($_ -match '"'){ $_.Replace('"','\"') }else{$_} })+$std+'-c'+$f.FullName+'-o'+$o) -RedirectStandardError "$o.txt" -PassThru -WindowStyle Hidden; $null=$p.Handle; [pscustomobject]@{p=$p;o=$o} }
$bad=0; foreach($j in $jobs){ $j.p.WaitForExit(); if($j.p.ExitCode){ $bad++; $j.o; Get-Content "$($j.o).txt" -TotalCount 12 } }; if($bad){ throw "$bad files failed" }
& "$bin\clang++.exe" -shared -o $Out (Get-ChildItem $obj -Filter *.o | % FullName) "$ol\ggml-base.dll" -fopenmp -ladvapi32 2>&1 | Select-Object -First 15 | % { "$_" }
if(Test-Path $Out){ "built $(Split-Path $Out -Leaf) $([math]::Round((Get-Item $Out).Length/1KB)) KB, $(@($jobs).Count) files compiled" }