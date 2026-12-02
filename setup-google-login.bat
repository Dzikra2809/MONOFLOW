@echo off
setlocal
cd /d "%~dp0"
echo =========================================================
echo   MONOFLOW — Setup Google Login ^& Deploy to Vercel
echo =========================================================
echo.

set /p GCID="1. Paste GOOGLE_CLIENT_ID lalu tekan Enter: "
set /p GCSEC="2. Paste GOOGLE_CLIENT_SECRET lalu tekan Enter: "

echo.
echo [1/2] Menyimpan GOOGLE_CLIENT_ID ^& GOOGLE_CLIENT_SECRET ke Vercel API...
backend\venv\Scripts\python.exe -c "import json, os, pathlib, httpx; auth=json.loads((pathlib.Path(os.environ['APPDATA'])/'com.vercel.cli'/'Data'/'auth.json').read_text())['token']; p=json.loads(pathlib.Path('.vercel/project.json').read_text()); pid=p['projectId']; oid=p['orgId']; h={'Authorization':f'Bearer {auth}'}; u=f'https://api.vercel.com/v10/projects/{pid}/env?teamId={oid}&upsert=true'; c=httpx.Client(timeout=15.0); r1=c.post(u, headers=h, json={'key':'GOOGLE_CLIENT_ID','value':os.environ['GCID'].strip(),'type':'encrypted','target':['production','preview','development']}); r2=c.post(u, headers=h, json={'key':'GOOGLE_CLIENT_SECRET','value':os.environ['GCSEC'].strip(),'type':'encrypted','target':['production','preview','development']}); print('   -> Tersimpan di Vercel!', r1.status_code, r2.status_code)"

echo.
echo [2/2] Men-deploy pembaruan ke Vercel Production...
if exist "%LOCALAPPDATA%\com.vercel.cli\Cache\builders-vlt" rmdir /s /q "%LOCALAPPDATA%\com.vercel.cli\Cache\builders-vlt"
call npx -y vercel@48.2.0 --prod --yes

echo.
echo Selesai! Silakan buka https://project-almvq.vercel.app
pause
endlocal
