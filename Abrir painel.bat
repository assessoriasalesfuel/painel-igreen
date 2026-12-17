@echo off
title Painel iGreen - deixe esta janela aberta
cd /d "%~dp0"
start "" http://localhost:8200
node --no-warnings servidor.js
pause
