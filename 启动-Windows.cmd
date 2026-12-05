@echo off
setlocal
pushd "%~dp0" || exit /b 1
where py >nul 2>nul
if not errorlevel 1 (
    py -3 start_lifelens.py %*
) else (
    python start_lifelens.py %*
)
if errorlevel 1 (
    echo If Python is missing, install Python 3.12 from https://www.python.org/downloads/ and retry.
    pause
    popd
    exit /b 1
)
popd
