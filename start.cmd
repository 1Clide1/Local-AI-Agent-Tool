@echo off
rem Starts Local AI Agent on Windows. Checks for Node.js first, which runs the app.
cd /d "%~dp0"
where node >nul 2>nul && node -e "const [a,b]=process.versions.node.split('.').map(Number);process.exit(a>22||(a===22&&b>=13)?0:1)" && goto start

echo Local AI Agent needs Node.js 22.13 or later, which is not on this computer yet.
where winget >nul 2>nul || goto website
choice /m "Install it now with Windows' own installer (winget)"
if errorlevel 2 goto website
winget install --exact --id OpenJS.NodeJS.LTS || goto website
echo.
echo Node.js is installed. Close this window and open start.cmd again.
pause
exit /b 0

:website
echo Get Node.js from its official website, then open start.cmd again.
start "" https://nodejs.org/en/download
pause
exit /b 1

:start
if not exist node_modules call npm install || (pause & exit /b 1)
call npm start || pause
