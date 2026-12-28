# Builds edith.vsix next to this script. Install it with: code --install-extension edith.vsix --force
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression, System.IO.Compression.FileSystem
$version = (Get-Content "$PSScriptRoot\package.json" -Raw | ConvertFrom-Json).version
$out = "$PSScriptRoot\edith.vsix"
if (Test-Path $out) { Remove-Item -LiteralPath $out }
$zip = [System.IO.Compression.ZipFile]::Open($out, 'Create')
function Add-Text($name, $text) {
  $writer = New-Object IO.StreamWriter($zip.CreateEntry($name).Open())
  $writer.Write($text); $writer.Dispose()
}
Add-Text '[Content_Types].xml' '<?xml version="1.0" encoding="utf-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="json" ContentType="application/json"/><Default Extension="js" ContentType="application/javascript"/><Default Extension="webp" ContentType="image/webp"/><Default Extension="jpg" ContentType="image/jpeg"/><Default Extension="py" ContentType="text/plain"/><Default Extension="ps1" ContentType="text/plain"/><Default Extension="css" ContentType="text/css"/><Default Extension="html" ContentType="text/html"/><Default Extension="svg" ContentType="image/svg+xml"/><Default Extension="md" ContentType="text/markdown"/><Default Extension="vsixmanifest" ContentType="text/xml"/></Types>'
Add-Text 'extension.vsixmanifest' "<?xml version=`"1.0`" encoding=`"utf-8`"?><PackageManifest Version=`"2.0.0`" xmlns=`"http://schemas.microsoft.com/developer/vsx-schema/2011`"><Metadata><Identity Language=`"en-US`" Id=`"ask-edith`" Version=`"$version`" Publisher=`"local`"/><DisplayName>Edith</DisplayName><Description xml:space=`"preserve`">Talk to your local Edith model.</Description></Metadata><Installation><InstallationTarget Id=`"Microsoft.VisualStudio.Code`"/></Installation><Dependencies/><Assets><Asset Type=`"Microsoft.VisualStudio.Code.Manifest`" Path=`"extension/package.json`" Addressable=`"true`"/></Assets></PackageManifest>"
foreach ($f in 'package.json', 'extension.js', 'session.js', 'brain.js', 'wait.js', 'tools.js', 'scripts.js', 'apps.js', 'control.js', 'ui.ps1', 'live.js', 'lookup.js', 'notes.js', 'library.js', 'parts.js', 'quick.js', 'live.ps1', 'live-calm.jpg', 'live-talking.jpg', 'live-reading.jpg', 'live-wink.jpg', 'finder.js', 'figures.js', 'common.js', 'cad.js', 'cad.py', 'kicad-new.js', 'files.js', 'office.js', 'pdf.js', 'web.js', 'browser.js', 'safety.js', 'store.js', 'panel.html', 'panel.css', 'panel.js', 'icon.svg', 'background.webp', 'portrait.webp', 'portrait-talking.webp', 'portrait-reading.jpg', 'portrait-wink.jpg', 'EDITH.md') {
  [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, "$PSScriptRoot\$f", "extension/$f") | Out-Null
}
foreach ($f in Get-ChildItem "$PSScriptRoot\parts" -Filter *.py) { [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, $f.FullName, "extension/parts/$($f.Name)") | Out-Null }
$zip.Dispose()
"Built $out ($version)"
