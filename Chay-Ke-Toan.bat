@echo off
chcp 65001 >nul
cd /d "%~dp0"
title Phan mem Ke toan TNHH - DUNG TAT CUA SO NAY KHI DANG DUNG
if not defined PORT set PORT=3000

where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo [LOI] May chua cai Node.js. Cai Node.js ban LTS tai https://nodejs.org roi chay lai file nay.
  echo.
  pause
  exit /b 1
)

rem node:sqlite (the database) works without a flag from Node 22.13 / 23.4; Node 24 LTS is recommended
node -e "const [a,b]=process.versions.node.split('.').map(Number);process.exit(a>=24||(a===23&&b>=4)||(a===22&&b>=13)?0:1)"
if errorlevel 1 (
  echo.
  echo [LOI] Node.js qua cu. Can ban 22.13 tro len, nen dung ban 24 LTS. Vui long cai ban LTS moi tai https://nodejs.org
  echo.
  pause
  exit /b 1
)

rem install when any library is missing, so a download cut off halfway is resumed on the next run
set NEED_INSTALL=
for %%p in (fastify exceljs @fastify\static @fastify\cookie) do if not exist "node_modules\%%p\package.json" set NEED_INSTALL=1
if defined NEED_INSTALL (
  echo Dang cai thu vien lan dau, can Internet, vui long doi...
  call npm install --omit=dev --no-audit --no-fund --loglevel=error
  if errorlevel 1 (
    echo [LOI] Cai thu vien that bai. Kiem tra Internet roi chay lai.
    pause
    exit /b 1
  )
)

netstat -ano | findstr ":%PORT% " | findstr LISTENING >nul
if not errorlevel 1 (
  echo Phan mem dang chay san. Dang mo trinh duyet...
  start "" http://localhost:%PORT%
  timeout /t 3 >nul
  exit /b 0
)

if not exist data mkdir data
echo.
echo ============================================================
echo   PHAN MEM KE TOAN DANG CHAY tai http://localhost:%PORT%
echo   Tai khoan lan dau: admin / admin  (nho doi mat khau)
echo   KHONG DONG cua so nay khi dang lam viec.
echo   Lam xong: dong cua so nay (hoac bam Ctrl+C) de tat.
echo ============================================================
echo.
start "" /min cmd /c "timeout /t 3 >nul & start http://localhost:%PORT%"
set LOG_LEVEL=warn
node src/server.js
echo.
echo Phan mem da dung. Neu co loi o tren, chup man hinh gui cho nguoi ho tro.
pause
