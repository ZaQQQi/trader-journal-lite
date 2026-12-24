@echo off
setlocal EnableExtensions
chcp 65001 >nul

rem Real Python 3.13 on this PC (not the Microsoft Store stub).
set "PY_HOME=%LOCALAPPDATA%\Programs\Python\Python313"
set "PY_SCRIPTS=%PY_HOME%\Scripts"
set "PY_LAUNCHER=%LOCALAPPDATA%\Programs\Python\Launcher"

if not exist "%PY_HOME%\python.exe" (
  echo [ERROR] python.exe not found:
  echo   %PY_HOME%\python.exe
  echo Install Python from python.org and tick "Add python.exe to PATH", then rerun this file.
  pause
  exit /b 1
)

echo Adding to the START of user PATH (ahead of WindowsApps stubs):
echo   %PY_HOME%
echo   %PY_SCRIPTS%
if exist "%PY_LAUNCHER%\py.exe" echo   %PY_LAUNCHER%
echo.

powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0fix-python-path.ps1"
if errorlevel 1 (
  echo [ERROR] Failed to update PATH.
  pause
  exit /b 1
)

echo.
echo Close Cursor completely and open it again so the terminal picks up PATH.
echo Then run:  python --version
echo Expected:  Python 3.13.x  and  where python  pointing to Python313, not WindowsApps.
echo.
pause
endlocal
