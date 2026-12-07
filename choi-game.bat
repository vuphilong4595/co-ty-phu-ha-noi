@echo off
rem Bat nhanh Co Ty Phu Ha Noi tren Windows (ban cua choi-game.sh)
rem   choi-game.bat        : bat server + link cong khai cho ban be o xa
rem   choi-game.bat --lan  : chi choi trong mang nha (cung Wi-Fi)
rem May chua cai Node.js / cloudflared thi tu dung ban chay lien trong thu muc runtime\ (khong can cai, khong can admin)
chcp 65001 >nul
cd /d "%~dp0"
if "%PORT%"=="" set PORT=3000
set URL=http://localhost:%PORT%
set TUNNEL=1
if /i "%1"=="--lan" set TUNNEL=0

rem ----- Node.js: uu tien ban da cai tren may, khong co thi dung runtime\node.exe -----
set "NODE_EXE="
where node >nul 2>&1 && set "NODE_EXE=node"
if not defined NODE_EXE if exist "%~dp0runtime\node.exe" (
  set "NODE_EXE=%~dp0runtime\node.exe"
  echo May chua cai Node.js, dung ban chay lien trong thu muc game ^(runtime\node.exe^).
)
if not defined NODE_EXE (
  echo Khong tim thay Node.js. Thu muc runtime\ bi thieu file node.exe.
  echo Hay chep lai DAY DU thu muc game, hoac cai Node.js o https://nodejs.org
  pause
  exit /b 1
)

rem ----- Thu vien cua game (node_modules) da co san trong thu muc -----
if not exist node_modules (
  where npm >nul 2>&1
  if errorlevel 1 (
    echo Thieu thu muc node_modules. Hay chep lai DAY DU thu muc game ^(ca node_modules^).
    pause
    exit /b 1
  )
  echo Lan dau chay, dang cai thu vien...
  call npm install --no-audit --no-fund || (pause & exit /b 1)
)

rem ----- cloudflared (link cho ban be o xa): server tu tim ban da cai hoac runtime\cloudflared.exe -----
if "%TUNNEL%"=="1" (
  where cloudflared >nul 2>&1
  if errorlevel 1 if exist "%~dp0runtime\cloudflared.exe" echo May chua cai cloudflared, dung ban chay lien trong thu muc game ^(runtime\cloudflared.exe^).
)

rem Server da chay san thi khong bat them
powershell -NoProfile -Command "try{Invoke-WebRequest -UseBasicParsing -TimeoutSec 2 '%URL%' >$null; exit 0}catch{exit 1}"
if not errorlevel 1 (
  echo Server game da chay san o %URL%
) else (
  echo Dang bat server game...
  start "Co Ty Phu - server" /min cmd /c ""%NODE_EXE%" server.js"
  powershell -NoProfile -Command "for($i=0;$i -lt 40;$i++){try{Invoke-WebRequest -UseBasicParsing -TimeoutSec 2 '%URL%' >$null; exit 0}catch{Start-Sleep -m 250}}; exit 1"
  if errorlevel 1 (
    echo Server khong bat duoc. Xem cua so "Co Ty Phu - server" de biet loi.
    pause
    exit /b 1
  )
)

start "" "%URL%"

echo.
echo ==============================================================
echo    CO TY PHU HA NOI DA SAN SANG
echo.
echo    Mo trang game, bam "Tao phong moi", roi bam "Copy link" trong
echo    phong cho de gui ban be qua Zalo / Messenger.
if "%TUNNEL%"=="1" (
  echo    Link cho ban be o xa ^(https://....trycloudflare.com^) tu hien
  echo    trong phong cho sau 5-15 giay. Link doi moi lan bat lai game.
) else (
  echo    Che do --lan: chi ban be cung Wi-Fi vao duoc.
)
echo.
echo    Tat game: dong cua so "Co Ty Phu - server".
echo ==============================================================
echo.
pause
