@echo off
rem Prepares and opens the Unreal client on Windows (run.sh on Linux). Arguments pass to the game, e.g. -IceSetup=simulation.
setlocal
if "%UE_ROOT%"=="" set "UE_ROOT=C:\Program Files\Epic Games\UE_5.8"
node "%~dp0tools\prepare.mjs" || exit /b 1
"%UE_ROOT%\Engine\Binaries\Win64\UnrealEditor.exe" "%~dp0IceRun.uproject" -game -windowed -ResX=1600 -ResY=900 %*
