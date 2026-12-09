@echo off
cd /d "%~dp0"
if not exist .env (
  echo ERROR: Copy .env.example to .env and configure MongoDB Atlas first.
  pause
  exit /b 1
)
if not exist node_modules (
  echo Installing required packages for the first run...
  npm install
)
npm start
pause
