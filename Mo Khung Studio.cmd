@echo off
setlocal
cd /d "%~dp0"
where node.exe >nul 2>&1
if errorlevel 1 (
  echo Can cai Node.js 22 tro len.
  pause
  exit /b 1
)
if not exist "node_modules\ffmpeg-static\ffmpeg.exe" (
  echo Can chay npm ci trong thu muc ung dung truoc khi mo.
  pause
  exit /b 1
)
node launch.js
if errorlevel 1 pause
