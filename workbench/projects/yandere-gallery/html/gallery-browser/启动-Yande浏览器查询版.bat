@echo off
cd /d "%~dp0"
curl.exe --noproxy "*" -fsI http://127.0.0.1:4389/ >nul 2>&1
if not errorlevel 1 goto open
start "Yande - 4389" bun gallery-browser.js
for /l %%i in (1,1,6) do (
  curl.exe --noproxy "*" -fsI http://127.0.0.1:4389/ >nul 2>&1 && goto open
  timeout /t 1 /nobreak >nul
)
echo Cannot start the gallery on port 4389.
pause
exit /b 1
:open
start "" http://127.0.0.1:4389/
