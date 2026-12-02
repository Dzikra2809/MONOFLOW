@echo off
setlocal
echo Starting MONOFLOW (Backend + Frontend on LAN)...

start "MONOFLOW Backend" cmd /k "cd /d "%~dp0backend" && call venv\Scripts\activate.bat && uvicorn main:app --host 0.0.0.0 --port 8000 --reload"
start "MONOFLOW Frontend" cmd /k "cd /d "%~dp0frontend" && npm run dev -- --host"

echo.
echo Local PC:     http://localhost:5173
echo Other Device: Check the "Network: http://192.168.x.x:5173/" URL in the MONOFLOW Frontend window!
echo.
endlocal
