@echo off
echo ============================================================
echo   VAMOD FK Trader - Iniciando sistema...
echo ============================================================

:: Matar processo anterior na porta 8888 se existir
for /f "tokens=5" %%a in ('netstat -ano ^| findstr ":8888 " ^| findstr "LISTENING"') do (
    echo Encerrando processo anterior (PID %%a)...
    taskkill /PID %%a /F >nul 2>&1
)

:: Ir para a pasta do projeto
cd /d "%~dp0"

:: Iniciar servidor em background
echo Iniciando vamod_server.py...
start "VAMOD Server" python vamod_server.py

:: Aguardar servidor subir
timeout /t 3 /nobreak >nul

:: Abrir navegador
echo Abrindo navegador...
start http://localhost:8888/Vamod_Garimpeiro_FK_trader.html

echo.
echo Servidor rodando. Feche a janela "VAMOD Server" para parar.
echo ============================================================
