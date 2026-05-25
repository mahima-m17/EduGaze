@echo off
setlocal
cd /d "%~dp0"

echo Packaging WebGazer extension...

:: Delete old zip if it exists
if exist webgazer-extension.zip del webgazer-extension.zip

:: Use PowerShell to create zip (excludes dev files and the zip itself)
powershell -NoProfile -Command ^
  "$src = Get-Location;" ^
  "$files = Get-ChildItem -Path $src -Exclude 'package-extension.bat','node_modules','.git','webgazer-extension.zip','src','*.md' | Where-Object { $_.Name -ne 'package-extension.bat' };" ^
  "Compress-Archive -Path $files.FullName -DestinationPath (Join-Path $src 'webgazer-extension.zip') -Force"

if exist webgazer-extension.zip (
    echo.
    echo Done! Created webgazer-extension.zip
    for %%A in (webgazer-extension.zip) do echo Size: %%~zA bytes
) else (
    echo ERROR: Failed to create zip
    exit /b 1
)

endlocal
