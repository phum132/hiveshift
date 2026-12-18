@echo off
setlocal
cd /d "%~dp0"
if not exist ".venv\Scripts\python.exe" (
    python -m venv .venv
    if errorlevel 1 goto problem
)
".venv\Scripts\python.exe" -c "import fastapi, numpy, uvicorn, websockets" 2>nul
if errorlevel 1 (
    echo Installing Python packages in this project's virtual environment...
    ".venv\Scripts\python.exe" -m pip install --disable-pip-version-check -e .
    if errorlevel 1 goto problem
)
echo Leave this window open while using HiveShift. Press Ctrl+C to stop.
".venv\Scripts\python.exe" -m hiveshift
if errorlevel 1 goto problem
exit /b 0
:problem
echo Check that Python 3.11-3.13 and pip are available. For manual setup see README.md.
pause
exit /b 1
