@echo off
rem ============================================================
rem  CodeMind AI - one-click launcher for Windows
rem  First run : creates backend\.venv, installs packages, creates backend\.env
rem  Every run : checks the setup, starts backend + frontend, opens the browser
rem ============================================================
setlocal EnableExtensions
cd /d "%~dp0"
title CodeMind AI launcher
echo.
echo  ==========================================
echo    CodeMind AI - starting
echo  ==========================================
echo.

rem ---- Find a real Python, not the Microsoft Store shortcut ----
set "PY="
py -3 -c "import sys" >nul 2>nul && set "PY=py -3"
if not defined PY (
  python -c "import sys" >nul 2>nul && set "PY=python"
)
if not defined PY (
  echo [FAIL] Python was not found.
  echo        Install Python 3.12 or newer from https://www.python.org
  echo        and tick "Add python.exe to PATH" during setup.
  goto :fail
)

where node >nul 2>nul
if errorlevel 1 (
  echo [FAIL] Node.js was not found.
  echo        Install Node.js 22 LTS from https://nodejs.org then open a new window.
  goto :fail
)

rem ---- 1. Python virtual environment ----
if exist "backend\.venv\Scripts\python.exe" goto :venv_ok
echo [1/4] Creating Python environment in backend\.venv ...
%PY% -m venv "backend\.venv"
if errorlevel 1 goto :fail
:venv_ok
set "VPY=%~dp0backend\.venv\Scripts\python.exe"

echo [2/4] Installing backend packages - quick when already installed ...
"%VPY%" -m pip install --disable-pip-version-check -q -r "backend\requirements.txt"
if errorlevel 1 goto :fail

if exist "backend\.env" goto :env_ok
copy "backend\.env.example" "backend\.env" >nul
echo.
echo [NOTE] Created backend\.env. Notepad opens now:
echo        paste your Gemini key after GEMINI_API_KEY=  then save and close Notepad.
start "" /wait notepad "backend\.env"
:env_ok

rem ---- 2. Frontend packages ----
if exist "frontend\node_modules\.bin\vite.cmd" (
  echo [3/4] Frontend packages found.
  goto :npm_ok
)
echo [3/4] Installing frontend packages - takes a minute the first time ...
pushd frontend
call npm ci --no-audit --no-fund
set "NPM_ERR=%errorlevel%"
popd
if not "%NPM_ERR%"=="0" goto :fail
:npm_ok

rem ---- 3. Setup report ----
echo [4/4] Checking setup ...
"%VPY%" check_setup.py
if errorlevel 1 goto :fail

rem ---- 4. Start both servers in their own windows ----
echo.
echo Starting backend  on http://127.0.0.1:8001 ...
start "CodeMind AI - backend (close to stop)" /d "%~dp0backend" cmd /k ""%VPY%" -m uvicorn app.main:app --host 127.0.0.1 --port 8001"

echo Starting frontend on http://localhost:5173 ...
start "CodeMind AI - frontend (close to stop)" /d "%~dp0frontend" cmd /k "npm run dev"

rem ---- 5. Wait for the backend, then open the browser ----
set /a tries=0
:wait_backend
curl -s -o nul http://127.0.0.1:8001/api/health >nul 2>nul
if not errorlevel 1 goto :open
set /a tries+=1
if %tries% geq 45 goto :open
timeout /t 1 /nobreak >nul
goto :wait_backend

:open
timeout /t 2 /nobreak >nul
start "" http://localhost:5173
echo.
echo  CodeMind AI is running at http://localhost:5173
echo  To stop it, close the two "CodeMind AI" windows.
echo.
pause
exit /b 0

:fail
echo.
echo Setup stopped because of the problem above.
pause
exit /b 1
