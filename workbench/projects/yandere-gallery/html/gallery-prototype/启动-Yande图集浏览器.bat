@echo off
cd /d "%~dp0"
start "" http://127.0.0.1:4388
bun gallery-local-server.js
pause
