@echo off
setlocal

echo [1/3] Building Dashboard...
cd apps\dashboard2
call pnpm install
call pnpm run build
if %ERRORLEVEL% neq 0 (
    echo Dashboard build failed!
    exit /b %ERRORLEVEL%
)
cd ..\..

echo [2/3] Building Server...
cd apps\server
call pnpm install
call pnpm run build
if %ERRORLEVEL% neq 0 (
    echo Server build failed!
    exit /b %ERRORLEVEL%
)
cd ..\..

echo [3/3] Checking for existing process on port 3000...
for /f "tokens=5" %%a in ('netstat -aon ^| findstr :3000 ^| findstr LISTENING') do (
    echo Found process with PID %%a listening on port 3000. Killing it...
    taskkill /F /PID %%a
)

echo Starting the server...
cd apps\server
call pnpm run start

endlocal
