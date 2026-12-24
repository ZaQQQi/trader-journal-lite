@echo off
setlocal EnableExtensions EnableDelayedExpansion
cd /d "%~dp0"

set "LOG=%~dp0build-desktop-setup.log"
set "RELEASE=%~dp0desktop\release"
set "LATEST=%RELEASE%\LATEST-SETUP.txt"

echo [%date% %time%] start> "%LOG%"
title Trader Journal - build Setup

echo.
echo  ============================================================
echo   Trader Journal - build Setup.exe  (sync + pack + verify)
echo  ============================================================
echo   Log: %LOG%
echo   Do NOT close this window until you see DONE.
echo.

where npm >nul 2>&1
if errorlevel 1 (
  echo  ERROR: npm not found. Install Node.js from https://nodejs.org/
  goto fail
)

if not exist "%~dp0desktop\node_modules\" (
  echo  [0] First run - installing desktop dependencies...
  call npm run desktop:install
  if errorlevel 1 goto fail
)

if not exist "%~dp0desktop\vendor\node_modules\" (
  echo  [0] Installing vendor dependencies...
  call npm run vendor:install --prefix desktop
  if errorlevel 1 goto fail
)

echo  Closing running Trader Journal / Electron...
taskkill /F /IM "Trader Journal.exe" >nul 2>&1
taskkill /F /IM "Trader Journal_PC.exe" >nul 2>&1
taskkill /F /IM electron.exe >nul 2>&1
timeout /t 2 /nobreak >nul

echo.
echo  [0] Check unified app version...
call npm run check:versions
if errorlevel 1 (
  echo  ERROR: version mismatch — run desktop:sync after bumping root package.json
  goto fail
)
for /f "usebackq delims=" %%V in (`node -p "require('./desktop/package.json').version"`) do set "APP_VER=%%V"
echo  App version: !APP_VER!

echo.
echo  [1/4] Sync src + server -^> desktop\vendor  (visible output)
call npm run desktop:sync
if errorlevel 1 (
  echo  ERROR: sync failed
  goto fail
)

echo.
echo  [2/4] Verify vendor has whale / calendar / developer panel...
call node "%~dp0desktop\scripts\verify-desktop-build.mjs" source
if errorlevel 1 (
  echo  ERROR: vendor source incomplete after sync
  goto fail
)

echo.
echo  [3/4] Pack Setup.exe  (sync again + build UI + electron-builder^)
echo        This takes 3-10 minutes. Output is on screen.
call npm run desktop:pack
if errorlevel 1 (
  echo  ERROR: pack failed
  goto fail
)

echo.
echo  [4/4] Verify built JS bundle...
call node "%~dp0desktop\scripts\verify-desktop-build.mjs" dist
if errorlevel 1 (
  echo  ERROR: vendor\dist missing expected features
  goto fail
)

set "SETUP="
if exist "%LATEST%" (
  for /f "usebackq delims=" %%L in ("%LATEST%") do (
    if not defined SETUP set "SETUP=%%L"
  )
)

if not defined SETUP (
  for /f "delims=" %%F in ('dir /b /o-d "%RELEASE%\Trader Journal Setup*.exe" 2^>nul') do (
    if not defined SETUP set "SETUP=%RELEASE%\%%F"
  )
)

if not defined SETUP (
  echo  ERROR: Setup.exe not found in desktop\release\
  goto fail
)

if not exist "!SETUP!" (
  echo  ERROR: LATEST path missing: !SETUP!
  goto fail
)

echo.
echo  ============================================================
echo   DONE - NEW installer ready
echo.
echo   Installer:
echo   !SETUP!
echo.
echo   Next:
echo   1. Run THIS Setup.exe (folder will open^)
echo   2. Finish install / repair
echo   3. Open shortcut "Trader Journal_PC" - NOT Chrome journal
echo   4. Check title bar version ^(should be !APP_VER!^)
echo   5. Sidebar must show "Whale Monitor"
echo  ============================================================
echo.

>> "%LOG%" echo DONE %date% %time%
>> "%LOG%" echo SETUP=!SETUP!

start "" "%RELEASE%"
echo  Press any key to launch Setup.exe...
pause >nul
start "" "!SETUP!"

echo.
echo  You can close this window after install finishes.
pause
exit /b 0

:fail
echo.
echo  ============================================================
echo   BUILD FAILED
echo   Log: %LOG%
echo  ============================================================
echo.
>> "%LOG%" echo FAILED %date% %time%
notepad "%LOG%" 2>nul
pause
exit /b 1
