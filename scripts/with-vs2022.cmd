@echo off
rem Run a command with the Visual Studio 2022 Build Tools C++ environment.
call "C:\Program Files (x86)\Microsoft Visual Studio\2022\BuildTools\VC\Auxiliary\Build\vcvars64.bat" >nul || exit /b 1
%*
