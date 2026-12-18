@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul || (echo Install Node.js 22 or newer. & goto fail)
if not exist ".venv\Scripts\python.exe" (
  py -3.12 -m venv .venv || py -3.13 -m venv .venv || goto fail
)
if not exist ".venv\installed-v2" (
  ".venv\Scripts\python.exe" -m pip --version >nul 2>nul
  if errorlevel 1 (
    ".venv\Scripts\python.exe" -m ensurepip --upgrade || goto fail
  )
  ".venv\Scripts\python.exe" -m pip install -r requirements.txt || goto fail
  echo ok> ".venv\installed-v2"
)
".venv\Scripts\python.exe" run.py --open
if errorlevel 1 goto fail
exit /b 0
:fail
echo Check Python 3.12 or 3.13, Node.js 22+, network and ports 3641 and 8001.
pause
exit /b 1
