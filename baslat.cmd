@echo off
cd /d "%~dp0"
chcp 65001 >nul
start "" /b cmd /c "timeout /t 2 /nobreak >nul && start http://localhost:3000"
node server.mjs
pause
