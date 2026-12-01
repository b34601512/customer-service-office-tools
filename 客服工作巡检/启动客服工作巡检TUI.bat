@echo off
setlocal EnableExtensions DisableDelayedExpansion
rem Customer-service daily inspection dashboard TUI. PURE ASCII ONLY (no BOM, CRLF).
rem Read-only: it never runs the inspection, never ticks items, never sends messages.

set "DIRS=%~dp0"
set "DIR=%DIRS:~0,-1%"
set "ENTRY=%DIRS%start-tui.cjs"

if not exist "%ENTRY%" (
  echo [ERROR] launcher not found: %ENTRY%
  pause
  exit /b 1
)

where node.exe >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js not found.
  pause
  exit /b 1
)

where wt.exe >nul 2>nul
if errorlevel 1 (
  start "" /max /D "%DIR%" node.exe "%ENTRY%"
) else (
  start "" wt.exe -w -1 -M --title "Inspection Dashboard" -d "%DIR%" node.exe "%ENTRY%"
)
exit /b 0
