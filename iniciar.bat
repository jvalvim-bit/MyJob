@echo off
chcp 65001 >nul
cd /d "%~dp0"
title Painel de Vagas
set "PROGRAMA=node_modules\electron\dist\electron.exe"
if exist "%PROGRAMA%" if exist "node_modules\pdfjs-dist" goto abrir
where node >nul 2>nul || (echo Instale o Node.js em https://nodejs.org e tente de novo. & pause & exit /b 1)
echo.
echo   Preparando o programa. So acontece na primeira vez e leva alguns minutos.
echo.
call npm install --no-audit --no-fund
if not exist "%PROGRAMA%" (echo. & echo   Nao consegui baixar o que falta. Confira a internet e abra de novo. & pause & exit /b 1)
:abrir
start "" "%PROGRAMA%" "%~dp0."
