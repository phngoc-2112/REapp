$ErrorActionPreference='Stop'
Set-Location -LiteralPath $PSScriptRoot
$app=(Resolve-Path '..\REEDIT-AI').Path
$env:REEDIT_HOME=Join-Path $app 'Verification'
$env:TEMP=Join-Path $PSScriptRoot '.tools'
$env:TMP=$env:TEMP
& "$app\runtime\python.exe" -B -X utf8 .\tests\test_online_music.py
if($LASTEXITCODE){throw 'Online music tests failed'}
& "$app\runtime\python.exe" -B -X utf8 .\tests\test_desktop.py
if($LASTEXITCODE){throw 'Engine tests failed'}
$env:REEDIT_VERIFY_HOME='1'
$before=Get-Date
$proc=Start-Process -FilePath "$app\REEDIT AI.exe" -ArgumentList '--verify' -PassThru -WindowStyle Hidden
if(!$proc.WaitForExit(60000)){Stop-Process -Id $proc.Id;throw 'Desktop verification timed out'}
$json=Get-Item -LiteralPath "$app\VerificationHome\verified.json"
if($proc.ExitCode -ne 0 -or $json.LastWriteTime -lt $before -or (Get-Content $json.FullName -Raw | ConvertFrom-Json).failure){throw 'Window startup failed'}
Write-Host "Desktop startup passed."
$env:REEDIT_VERIFY_HOME='0'
$before=Get-Date
$proc=Start-Process -FilePath "$app\REEDIT AI.exe" -ArgumentList '--verify' -PassThru -WindowStyle Hidden
if(!$proc.WaitForExit(120000)){Stop-Process -Id $proc.Id;throw 'Editor verification timed out'}
$json=Get-Item -LiteralPath "$app\Verification\verified.json"
$result=Get-Content $json.FullName -Raw | ConvertFrom-Json
if($proc.ExitCode -ne 0 -or $json.LastWriteTime -lt $before -or $result.failure -or $result.count -ne 5 -or $result.reference -le 0 -or $result.result -le 0 -or $result.played -le 0){throw "Editor verification failed: $($result.failure)"}
Write-Host "Desktop render and playback passed."
