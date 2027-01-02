#Requires -RunAsAdministrator
<#
.SYNOPSIS
  Quita el servicio «Vitrina Edge» y sus archivos.
.DESCRIPTION
  Conserva la credencial para poder reinstalar, salvo con -BorrarCredencial. El agente se revoca desde la pantalla
  «Agentes locales».
#>
param([switch]$BorrarCredencial)
$ErrorActionPreference = 'Stop'

$Servicio = 'VitrinaEdge'
$Destino = Join-Path $env:ProgramFiles 'Vitrina\Edge'
$Datos = Join-Path $env:ProgramData 'Vitrina\Edge'

if (Get-Service $Servicio -ErrorAction SilentlyContinue) {
  Stop-Service $Servicio
  & (Join-Path $Destino 'vitrina-edge.exe') uninstall | Out-Host
  if ($LASTEXITCODE -ne 0) { throw 'No se pudo quitar el servicio.' }
}
if (Test-Path $Destino) { Remove-Item $Destino -Recurse -Force }
if ($BorrarCredencial -and (Test-Path $Datos)) { Remove-Item $Datos -Recurse -Force }

if (Test-Path $Datos) { Write-Host "La credencial sigue en $Datos. Usa -BorrarCredencial para quitarla." }
Write-Host 'Vitrina Edge desinstalado. Revoca el agente en la pantalla «Agentes locales».' -ForegroundColor Green
