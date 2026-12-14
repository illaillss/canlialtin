@echo off
cd /d "%~dp0"
chcp 65001 >nul

if not exist node_modules (
  echo Bagimliliklar kuruluyor...
  call npm install
)

if not exist .dev.vars (
  echo UYARI: .dev.vars dosyasi yok.
  echo .dev.vars.example dosyasini .dev.vars olarak kopyalayip doldurun.
  echo.
)

start "" /b cmd /c "timeout /t 3 /nobreak >nul && start http://localhost:8787"
call npm run dev
pause
