@echo off
chcp 65001 >nul
cd /d "%~dp0"
title Cai tro ly AI cho Phan mem Ke toan TNHH

echo ============================================================
echo   CAI TRO LY AI (Claude Desktop) CHO PHAN MEM KE TOAN TNHH
echo ============================================================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo [LOI] May chua cai Node.js. Cai Node.js ban LTS tai https://nodejs.org roi chay lai file nay.
  echo.
  pause
  exit /b 1
)

node -e "const [a,b]=process.versions.node.split('.').map(Number);process.exit(a>=24||(a===23&&b>=4)||(a===22&&b>=13)?0:1)"
if errorlevel 1 (
  echo [LOI] Node.js qua cu. Can ban 22.13 tro len, nen dung ban 24 LTS: https://nodejs.org
  echo.
  pause
  exit /b 1
)

rem the assistant runs the program's own code, so it needs the same libraries as Chay-Ke-Toan.bat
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

echo Tro ly AI duoc phep lam gi?
echo   [1] Xem so lieu va them / sua / xoa chung tu, danh muc (luon cho xem truoc, chi lam khi ban dong y)
echo   [2] Chi xem so lieu
echo   [3] Go tro ly AI khoi Claude Desktop
choice /c 123 /n /m "Chon 1, 2 hoac 3: "
set CHON=%errorlevel%
echo.

if "%CHON%"=="3" (
  node src\mcp\cai-dat.js --go-bo
) else if "%CHON%"=="2" (
  node src\mcp\cai-dat.js --chi-doc
) else (
  node src\mcp\cai-dat.js
)
echo.
pause
