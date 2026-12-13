@echo off
rem Vyrobí celý díl: vyrob.bat dil01
chcp 65001 >nul
cd /d "%~dp0"
set DIL=%1
if "%DIL%"=="" set DIL=dil01
if not exist node_modules\playwright (
  echo Instaluji playwright...
  call npm install
)
echo === 1/2 Hlasy, hudba a casova osa ===
python nastroje\hlasy.py %DIL% || goto chyba
echo === 2/2 Natacim video ===
node nastroje\natoc.js %DIL% || goto chyba
echo.
echo Hotovo: vystup\%DIL%\Hlubina9_%DIL%.mp4
start "" "vystup\%DIL%"
goto :eof
:chyba
echo Neco se nepovedlo, podivej se na chybu vyse (a do NAVOD.md).
pause
