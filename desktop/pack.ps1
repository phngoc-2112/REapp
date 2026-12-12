$ErrorActionPreference='Stop'
Set-Location -LiteralPath $PSScriptRoot
$app=(Resolve-Path '..\REEDIT-AI').Path
Copy-Item -Path .\README.md,.\settings.example.json,.\THIRD_PARTY.md -Destination $app -Force
$licenses=Join-Path $app 'bin\licenses'
New-Item -ItemType Directory -Path $licenses -Force | Out-Null
foreach($lib in @('react','react-dom','scheduler','lucide-react','tailwindcss')){
 Copy-Item -LiteralPath ".\node_modules\$lib\LICENSE" -Destination "$licenses\$lib.txt" -Force
}
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$release=Join-Path (Split-Path $app -Parent) 'REEDIT-AI-Windows-x64.zip'
$temp=Join-Path $PSScriptRoot ('.tools\release-'+[Guid]::NewGuid().ToString('N')+'.zip')
$zip=[IO.Compression.ZipFile]::Open($temp,[IO.Compression.ZipArchiveMode]::Create)
try{
 $files=foreach($name in @('REEDIT AI.exe','Microsoft.Web.WebView2.Core.dll','Microsoft.Web.WebView2.WinForms.dll','WebView2Loader.dll','WebView2-LICENSE.txt','WebView2-NOTICE.txt','README.md','settings.example.json','THIRD_PARTY.md')){Get-Item -LiteralPath (Join-Path $app $name)}
 $files+=foreach($name in @('engine','bin','runtime','ui')){Get-ChildItem -LiteralPath (Join-Path $app $name) -Recurse -File | Where-Object FullName -NotMatch '\\__pycache__\\'}
 foreach($file in $files){
  $name='REEDIT-AI/'+$file.FullName.Substring($app.Length+1).Replace('\','/')
  [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip,$file.FullName,$name,[IO.Compression.CompressionLevel]::Fastest) | Out-Null
 }
}finally{$zip.Dispose()}
$archive=[IO.Compression.ZipFile]::OpenRead($temp)
try{
 if(!$archive.GetEntry('REEDIT-AI/REEDIT AI.exe') -or !$archive.GetEntry('REEDIT-AI/engine/main.py') -or !$archive.GetEntry('REEDIT-AI/ui/index.html') -or !$archive.GetEntry('REEDIT-AI/runtime/python.exe') -or ($archive.Entries | Where-Object FullName -Match '^REEDIT-AI/(Data|Verification|VerificationHome)/')){throw 'Archive verification failed'}
 Write-Host "Package files: $($archive.Entries.Count)"
}finally{$archive.Dispose()}
Copy-Item -LiteralPath $temp -Destination $release -Force
Remove-Item -LiteralPath $temp
Get-Item -LiteralPath $release | Select-Object FullName,Length
Get-FileHash -LiteralPath $release -Algorithm SHA256 | Format-List

