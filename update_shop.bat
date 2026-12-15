@echo off
chcp 65001 >nul
cd /d "%~dp0"
if "%~1"=="" (
    python update_shop.py
) else (
    python update_shop.py "%~1"
)
echo.
pause
