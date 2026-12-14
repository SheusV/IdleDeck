@echo off
setlocal
cd /d "%~dp0" || goto incomplete
for %%F in (package.json src\desktop.js src\performance.js src\bridge.js src\registry.js src\deck.js src\deck.html src\deck.css) do if not exist "%%F" goto incomplete
set "ELECTRON_RUN_AS_NODE="
set "VER=44.12.2"
if exist "runtime\%VER%\electron.exe" goto launch
echo Preparando Electron %VER% x64 na pasta do projeto...
powershell.exe -NoProfile -Command "$ErrorActionPreference='Stop'; $ProgressPreference='SilentlyContinue'; $v=$env:VER; $name='electron-v'+$v+'-win32-x64.zip'; $url='https://github.com/electron/electron/releases/download/v'+$v+'/'; $dir=New-Item -ItemType Directory -Force -Path runtime; $tmp=New-Item -ItemType Directory -Path (Join-Path $dir.FullName ([guid]::NewGuid().ToString())); $zip=Join-Path $tmp.FullName $name; $list=Join-Path $tmp.FullName 'hashes.txt'; Invoke-WebRequest -UseBasicParsing ($url+'SHASUMS256.txt') -OutFile $list; $hashes=Get-Content -Raw -LiteralPath $list; $line=($hashes -split '\n' | Where-Object { $_.Trim().EndsWith(' '+$name) -or $_.Trim().EndsWith('*'+$name) }); if(!$line){throw 'Hash ausente'}; Invoke-WebRequest -UseBasicParsing ($url+$name) -OutFile $zip; if((Get-FileHash $zip -Algorithm SHA256).Hash -ne ($line -split '\s+')[0]){throw 'SHA256 incorreto'}; Expand-Archive -LiteralPath $zip -DestinationPath ($tmp.FullName+'\bin'); Move-Item -LiteralPath ($tmp.FullName+'\bin') -Destination ('runtime\'+$v); Remove-Item -LiteralPath $zip"
if not "%errorlevel%"=="0" goto fail
:launch
if not exist "IdleDeck.lnk" powershell.exe -NoProfile -Command "try { $ErrorActionPreference='Stop'; $dir=(Get-Location).Path; $s=(New-Object -ComObject WScript.Shell).CreateShortcut((Join-Path $dir 'IdleDeck.lnk')); $s.TargetPath=Join-Path $dir ('runtime\'+$env:VER+'\electron.exe'); $s.Arguments=[string][char]34+$dir+[char]34; $s.WorkingDirectory=$dir; $s.Description='Abrir IdleDeck'; $s.Save() } catch { exit 0 }"
start "" "%CD%\runtime\%VER%\electron.exe" "%CD%"
if not "%errorlevel%"=="0" goto fail
exit /b 0
:fail
echo Falha ao iniciar. Codigo %errorlevel%. Confira a mensagem acima.
pause
exit /b 1


:incomplete
echo O IdleDeck esta incompleto. Feche esta janela.
echo Clique com o botao direito no ZIP e escolha Extrair tudo.
echo Abra Iniciar.cmd na pasta extraida, junto de package.json e src.
pause
exit /b 2


