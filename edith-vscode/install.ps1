# Puts Edith on this computer: the desktop app (Start menu, desktop icon, Ctrl+Alt+J) and the VS Code add-on.
# Changes nothing outside your own account. To remove the desktop app, delete the two "Edith" shortcuts and the .edith\app folder.
$ErrorActionPreference = 'Stop'
# Looked for first, so that nothing is half installed when one of them is missing.
$codeFolder = @("$env:LOCALAPPDATA\Programs\Microsoft VS Code", "$env:ProgramFiles\Microsoft VS Code") | Where-Object { Test-Path "$_\Code.exe" } | Select-Object -First 1
if (-not $codeFolder) { throw 'Edith runs on the engine inside VS Code, and VS Code was not found. Get it from https://code.visualstudio.com and run this again.' }
$python = @(Get-ChildItem "$env:LOCALAPPDATA\Programs\Python" -Directory -ErrorAction SilentlyContinue) + @(Get-ChildItem $env:ProgramFiles -Directory -Filter 'Python3*' -ErrorAction SilentlyContinue) | ForEach-Object { Join-Path $_.FullName 'pythonw.exe' } | Where-Object { Test-Path $_ } | Sort-Object { [int]((Split-Path (Split-Path $_) -Leaf) -replace '\D') } -Descending | Select-Object -First 1
if (-not $python) { $python = Get-Command pythonw.exe -All -ErrorAction SilentlyContinue | Where-Object { $_.Source -notlike '*\WindowsApps\*' } | Select-Object -First 1 -ExpandProperty Source }
if (-not $python) { throw 'Python is needed for the Edith shortcut, and it was not found. Get it from https://www.python.org and run this again.' }
$app = Join-Path $env:USERPROFILE '.edith\app'
New-Item -ItemType Directory -Force $app | Out-Null

# Her personality file is yours. It is only refreshed if you never changed it.
$mine = Join-Path $env:USERPROFILE '.edith\EDITH.md'
$shipped = Join-Path $app 'EDITH.md'
if (Test-Path $mine) {
  if ((Test-Path $shipped) -and (Get-FileHash $mine).Hash -eq (Get-FileHash $shipped).Hash) { Copy-Item "$PSScriptRoot\EDITH.md" $mine -Force; 'Personality: updated.' }
  elseif ((Get-FileHash $mine).Hash -ne (Get-FileHash "$PSScriptRoot\EDITH.md").Hash) { Copy-Item "$PSScriptRoot\EDITH.md" (Join-Path $env:USERPROFILE '.edith\EDITH.new.md') -Force; 'Personality: you changed yours, so it was kept. The new one is in EDITH.new.md.' }
}
foreach ($f in 'desktop.js', 'desktop-page.js', 'prepare.js', 'session.js', 'brain.js', 'wait.js', 'tools.js', 'scripts.js', 'apps.js', 'control.js', 'ui.ps1', 'live.js', 'lookup.js', 'notes.js', 'library.js', 'parts.js', 'quick.js', 'chrome.js', 'live.ps1', 'live-calm.jpg', 'live-talking.jpg', 'live-reading.jpg', 'live-wink.jpg', 'finder.js', 'figures.js', 'common.js', 'cad.js', 'cad.py', 'kicad-new.js', 'files.js', 'office.js', 'pdf.js', 'web.js', 'browser.js', 'safety.js', 'store.js', 'panel.html', 'panel.css', 'panel.js', 'icon-neon.svg', 'background.webp', 'portrait.webp', 'portrait-talking.webp', 'portrait-reading.jpg', 'portrait-wink.jpg', 'EDITH.md', 'edith.pyw') {
  Copy-Item -LiteralPath "$PSScriptRoot\$f" -Destination $app -Force
}

# Ready-made code she copies into projects.
New-Item -ItemType Directory -Force "$app\parts" | Out-Null
Copy-Item "$PSScriptRoot\parts\*.py" "$app\parts" -Force

# The button for Chrome. The two sides know each other by a secret made here, on this computer. It stays the same when she is updated.
$panel = Join-Path $env:USERPROFILE '.edith\chrome'
New-Item -ItemType Directory -Force $panel | Out-Null
Copy-Item "$PSScriptRoot\chrome\*" $panel -Force
New-Item -ItemType Directory -Force "$app\chrome" | Out-Null
Copy-Item -LiteralPath "$PSScriptRoot\chrome\say.js" -Destination "$app\chrome" -Force
foreach ($f in 'background.webp', 'portrait.webp', 'portrait-talking.webp', 'portrait-reading.jpg') { Copy-Item -LiteralPath "$PSScriptRoot\$f" -Destination $panel -Force }
if (-not (Test-Path "$panel\link.json")) {
  $bytes = New-Object byte[] 32; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
  [IO.File]::WriteAllText("$panel\link.json", '{"secret":"' + (($bytes | ForEach-Object { $_.ToString('x2') }) -join '') + '"}')
}
"Chrome button: $panel"

# A yellow plate with cyan glasses, drawn at the sizes Windows uses.
Add-Type -AssemblyName System.Drawing
$pngs = foreach ($size in 16, 24, 32, 48, 256) {
  $bitmap = New-Object Drawing.Bitmap $size, $size
  $g = [Drawing.Graphics]::FromImage($bitmap); $g.SmoothingMode = 'AntiAlias'; $g.ScaleTransform($size / 64, $size / 64)
  $points = [Drawing.PointF[]]@((New-Object Drawing.PointF 14, 2), (New-Object Drawing.PointF 62, 2), (New-Object Drawing.PointF 62, 46), (New-Object Drawing.PointF 46, 62), (New-Object Drawing.PointF 2, 62), (New-Object Drawing.PointF 2, 14))
  $g.FillPolygon((New-Object Drawing.SolidBrush ([Drawing.ColorTranslator]::FromHtml('#060b0a'))), $points)
  $g.DrawPolygon((New-Object Drawing.Pen ([Drawing.ColorTranslator]::FromHtml('#ffb900')), 4), $points)
  $pen = New-Object Drawing.Pen ([Drawing.ColorTranslator]::FromHtml('#52e0e6')), 5
  $g.DrawEllipse($pen, 10, 23, 19, 19); $g.DrawEllipse($pen, 35, 23, 19, 19); $g.DrawLine($pen, 29, 31, 35, 31)
  $g.Dispose(); $stream = New-Object IO.MemoryStream; $bitmap.Save($stream, [Drawing.Imaging.ImageFormat]::Png); $bitmap.Dispose()
  [pscustomobject]@{ Size = $size; Bytes = $stream.ToArray() }
}
[IO.File]::WriteAllBytes("$app\edith.png", ($pngs | Where-Object Size -eq 256).Bytes)
$out = New-Object IO.BinaryWriter ([IO.File]::Create("$app\edith.ico"))
$out.Write([uint16]0); $out.Write([uint16]1); $out.Write([uint16]$pngs.Count)
$offset = 6 + 16 * $pngs.Count
foreach ($p in $pngs) {
  $out.Write([byte]($p.Size % 256)); $out.Write([byte]($p.Size % 256)); $out.Write([uint16]0); $out.Write([uint16]1); $out.Write([uint16]32)
  $out.Write([uint32]$p.Bytes.Length); $out.Write([uint32]$offset); $offset += $p.Bytes.Length
}
foreach ($p in $pngs) { $out.Write([byte[]]$p.Bytes) }
$out.Close()

# Lets her notifications say "Edith", with her icon. To remove it, delete this one key.
$toast = 'HKCU:\Software\Classes\AppUserModelId\Edith'
New-Item -Path $toast -Force | Out-Null
Set-ItemProperty -Path $toast -Name DisplayName -Value 'Edith'
Set-ItemProperty -Path $toast -Name IconUri -Value "$app\edith.png"

$shell = New-Object -ComObject WScript.Shell
foreach ($place in [Environment]::GetFolderPath('Programs'), [Environment]::GetFolderPath('Desktop')) {
  $link = $shell.CreateShortcut("$place\Edith.lnk")
  $link.TargetPath = $python
  $link.Arguments = "`"$app\edith.pyw`""
  $link.WorkingDirectory = $app
  $link.IconLocation = "$app\edith.ico"
  $link.Description = 'Talk to Edith'
  if ($place -eq [Environment]::GetFolderPath('Programs')) { $link.Hotkey = 'CTRL+ALT+J' }
  $link.Save()
  "Shortcut: $place\Edith.lnk"
}
# The speed settings (fast wake-up, threads, guessing, the faster engine) are not touched here. They were made for one laptop: see speed.ps1.

& "$PSScriptRoot\pack.ps1"
$ErrorActionPreference = 'Continue' # VS Code prints harmless warnings, which must not stop the last steps
& "$codeFolder\bin\code.cmd" --install-extension "$PSScriptRoot\edith.vsix" --force
'Edith is installed. Using the screen and Discord are off until someone ticks them in her window.'
