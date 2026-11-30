@echo off
setlocal
chcp 65001 >nul
echo ==============================================================
echo   Gerar o instalador do GeoAutoEngine (Civil 3D 2026)
echo ==============================================================
echo   Roda os testes, compila o plugin e cria o GeoAutoEngine3_Setup.exe.
echo   Pode levar alguns minutos.
echo.
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\build-release.ps1" %*
if errorlevel 1 (
  echo.
  echo [ERRO] O instalador NAO foi gerado. Mande um print desta janela.
  pause
  exit /b 1
)
echo.
echo [OK] Instalador pronto. A pasta vai abrir agora:
echo      %~dp0artifacts\release\installer
start "" "%~dp0artifacts\release\installer"
echo.
pause
