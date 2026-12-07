@echo off
setlocal
where pyw.exe >nul 2>nul
if not errorlevel 1 (
    start "" pyw.exe -3 "%~dp0gamenet.py"
    exit /b
)
if exist "C:\Program Files\WindowsApps\OpenAI.CodexPrimaryRuntime.v26-1123-915-0_26.1123.915.0_x64__3k8sg7r9htsxt\dependencies\python\pythonw.exe" (
    start "" "C:\Program Files\WindowsApps\OpenAI.CodexPrimaryRuntime.v26-1123-915-0_26.1123.915.0_x64__3k8sg7r9htsxt\dependencies\python\pythonw.exe" "%~dp0gamenet.py"
    exit /b
)
echo Can cai Python 3 co Tkinter de mo tro ly Game Net.
pause
