$ErrorActionPreference='Stop'
Set-Location -LiteralPath $PSScriptRoot
$app=(Resolve-Path '..\REEDIT-AI').Path
$env:TEMP=Join-Path $PSScriptRoot '.tools'
$env:TMP=$env:TEMP
$env:npm_config_cache=Join-Path $env:TEMP 'npm'
Copy-Item -Path .\engine\*.py -Destination "$app\engine" -Force
Copy-Item -Path .\engine\*.frag -Destination "$app\engine" -Force
Copy-Item -LiteralPath .\.tools\webview\LICENSE.txt -Destination "$app\WebView2-LICENSE.txt" -Force
Copy-Item -LiteralPath .\.tools\webview\NOTICE.txt -Destination "$app\WebView2-NOTICE.txt" -Force
Copy-Item -Path .\README.md,.\settings.example.json,.\THIRD_PARTY.md -Destination $app -Force
Copy-Item -LiteralPath .\node_modules\ffmpeg-static\ffmpeg.exe.LICENSE -Destination "$app\bin\FFmpeg-LICENSE.txt" -Force
& "$app\runtime\python.exe" -B -X utf8 .\host\icon.py
if ($LASTEXITCODE) {throw 'Icon creation failed'}
& "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /target:winexe /platform:x64 /optimize+ /win32icon:.tools\icon.ico "/out:$app\REEDIT AI.exe" "/r:$app\Microsoft.Web.WebView2.Core.dll" "/r:$app\Microsoft.Web.WebView2.WinForms.dll" /r:System.Web.Extensions.dll .\host\Studio.cs
if ($LASTEXITCODE) {throw 'Native build failed'}
npm.cmd run build
if ($LASTEXITCODE) {throw 'UI build failed'}
Write-Host "Built $app\REEDIT AI.exe"
