@echo off
setlocal
chcp 65001 >nul
where node.exe >nul 2>nul
if errorlevel 1 (
  echo Please install Node.js 24 and run this launcher again.
  pause
  exit /b 1
)
node "%~dp0server.mjs"
if errorlevel 1 pause

