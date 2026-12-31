@echo off
setlocal
chcp 65001 >nul 2>&1
title Lumina Steam Theme Installer

set "SCRIPT_DIR=%~dp0"
set "PS1=%SCRIPT_DIR%install.ps1"

where pwsh >nul 2>&1
if %errorlevel%==0 (
    set "PS_EXE=pwsh.exe"
) else (
    set "PS_EXE=powershell.exe"
)

if exist "%PS1%" (
    "%PS_EXE%" -NoProfile -ExecutionPolicy Bypass -File "%PS1%" -Pause %*
) else (
    "%PS_EXE%" -NoProfile -ExecutionPolicy Bypass -Command "[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12; $u='https://raw.githubusercontent.com/Fisnetia/Lumina-Steam-Theme/main/install.ps1'; $tmp=Join-Path ([IO.Path]::GetTempPath()) ('lumina-install-' + [Guid]::NewGuid().ToString('N') + '.ps1'); $ok=$false; $used=''; foreach($p in @('','https://gh-proxy.org/','https://hk.gh-proxy.org/','https://gh-proxy.com/')){ try{ Invoke-WebRequest -Uri ($p+$u) -OutFile $tmp -UseBasicParsing -TimeoutSec 10; if((Get-Item $tmp).Length -gt 0){ $ok=$true; $used=$p; break } }catch{} }; if(-not $ok){ Remove-Item -LiteralPath $tmp -Force -ErrorAction SilentlyContinue; Write-Host '[X] Failed to download install.ps1 from GitHub.' -ForegroundColor Red; Write-Host 'Press any key to close...'; [void][Console]::ReadKey($true); exit 1 }; if($used){ Write-Host ('[!] GitHub is unreachable. install.ps1 came from the third-party mirror ' + $used + ' and cannot be verified; it may request administrator rights.') -ForegroundColor Yellow; if((Read-Host 'Run it anyway? [y/N]') -notmatch '^[yY]$'){ Remove-Item -LiteralPath $tmp -Force -ErrorAction SilentlyContinue; exit 1 } }; & $tmp -Pause -CleanupScript $tmp"
)
endlocal
