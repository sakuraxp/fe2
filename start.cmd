@echo off
setlocal
if not exist "%~dp0game.html" call "%~dp0init.cmd"
if not exist "%~dp0game.html" exit /b 1
start "" "%~dp0game.html"
