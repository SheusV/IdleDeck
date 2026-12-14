param([string]$RuntimePath = '',[string]$OutputPath = 'dist')
$ErrorActionPreference='Stop'
$ProgressPreference='SilentlyContinue'
$appVersion=(Get-Content -Raw (Join-Path $PSScriptRoot 'package.json') | ConvertFrom-Json).version
if($appVersion -notmatch '^\d+\.\d+\.\d+(-[a-zA-Z0-9.-]+)?$'){throw 'Invalid version'}
$electron='44.12.2'
$folder=New-Item -ItemType Directory -Path (Join-Path ([IO.Path]::GetTempPath()) ([guid]::NewGuid().ToString()))
if(!$RuntimePath){
  $name="electron-v$electron-win32-x64.zip"
  $archive=Join-Path $folder.FullName $name
  Invoke-WebRequest -UseBasicParsing -Uri "https://github.com/electron/electron/releases/download/v$electron/$name" -OutFile $archive
  if((Get-FileHash $archive -Algorithm SHA256).Hash -ne '32068f41ef9675b08358d9a0e90566eea3fdd5046ce259db0d7cce22fe83c821'){throw 'Incorrect runtime checksum'}
  $RuntimePath=Join-Path $folder.FullName 'runtime'
  Expand-Archive -LiteralPath $archive -DestinationPath $RuntimePath
}
$runtime=(Resolve-Path -LiteralPath $RuntimePath).Path
if((Get-Content -LiteralPath (Join-Path $runtime 'version') -Raw).Trim() -ne $electron){throw 'Unexpected Electron version'}
$out=(New-Item -ItemType Directory -Path $OutputPath -Force).FullName
$root=(New-Item -ItemType Directory -Path (Join-Path $folder.FullName 'IdleDeck')).FullName
$app=Join-Path $root 'resources/app'
New-Item -ItemType Directory -Path (Join-Path $app 'src'),(Join-Path $root 'locales') -Force | Out-Null
foreach($file in 'chrome_100_percent.pak','chrome_200_percent.pak','d3dcompiler_47.dll','dxcompiler.dll','dxil.dll','ffmpeg.dll','icudtl.dat','LICENSE','LICENSES.chromium.html','resources.pak','snapshot_blob.bin','v8_context_snapshot.bin','version','vk_swiftshader_icd.json','vk_swiftshader.dll','vulkan-1.dll'){
  Copy-Item -LiteralPath (Join-Path $runtime $file) -Destination $root
}
Copy-Item -LiteralPath (Join-Path $runtime 'electron.exe') -Destination (Join-Path $root 'IdleDeck.exe')
Get-ChildItem -LiteralPath (Join-Path $runtime 'locales') -File | Where-Object Name -Match '^[a-zA-Z0-9-]+\.pak$' | Copy-Item -Destination (Join-Path $root 'locales')
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'package.json') -Destination $app
foreach($file in 'bridge.js','deck.css','deck.html','deck.js','desktop.js','performance.js','registry.js'){
  Copy-Item -LiteralPath (Join-Path $PSScriptRoot "src/$file") -Destination (Join-Path $app 'src')
}
@(
  "IdleDeck $appVersion - Windows x64"
  '1. Extraia a pasta inteira antes de executar.'
  '2. Abra IdleDeck.exe. Mantenha os demais arquivos na mesma pasta.'
  '3. Para encerrar completamente, use Sair no aplicativo ou na bandeja.'
  'Os perfis ficam no Windows em %APPDATA%\idledeck. Preserve a privacidade dessa pasta.'
  'https://github.com/SheusV/IdleDeck'
) | Set-Content -LiteralPath (Join-Path $root 'LEIA-ME.txt') -Encoding ascii
Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip=Join-Path $out "IdleDeck-$appVersion-win-x64.zip"
[IO.Compression.ZipFile]::CreateFromDirectory($root,$zip,[IO.Compression.CompressionLevel]::Optimal,$true)
$sum=(Get-FileHash $zip -Algorithm SHA256).Hash.ToLowerInvariant()
"$sum  $([IO.Path]::GetFileName($zip))" | Set-Content -LiteralPath "$zip.sha256" -Encoding ascii
Get-Item $zip | Select-Object Name,Length
