@echo off
rem Desliga a barra da Mesa e devolve a do Windows (o app das telas faz a troca em 1 s).
del "%~dp0config\barra.on" 2>nul
