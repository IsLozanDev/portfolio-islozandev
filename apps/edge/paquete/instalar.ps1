#Requires -RunAsAdministrator
<#
.SYNOPSIS
  Instala el agente local de Vitrina como servicio de Windows.
.DESCRIPTION
  Enrola el equipo con un código de la pantalla «Agentes locales» y registra el servicio «Vitrina Edge».
  En un equipo ya enrolado solo actualiza los archivos, salvo con -Reemplazar.
#>
param(
  [string]$Codigo,
  [string]$Url,
  [string]$Nombre = $env:COMPUTERNAME,
  [switch]$Reemplazar
)
$ErrorActionPreference = 'Stop'

$Servicio = 'VitrinaEdge'
$Destino = Join-Path $env:ProgramFiles 'Vitrina\Edge'
$Credencial = Join-Path $env:ProgramData 'Vitrina\Edge\credencial.json'
$Archivos = 'node.exe', 'agente.cjs', 'vitrina-edge.exe', 'vitrina-edge.xml', 'desinstalar.ps1', 'LICENCIAS.txt'

function Invoke-Programa([string]$Programa, [string[]]$Argumentos, [string]$Fallo) {
  & $Programa @Argumentos | Out-Host
  if ($LASTEXITCODE -ne 0) { throw $Fallo }
}

foreach ($archivo in $Archivos) {
  if (-not (Test-Path (Join-Path $PSScriptRoot $archivo))) { throw "Falta $archivo. Descomprime el .zip completo antes de instalar." }
}

# Antes de tocar nada: si el enrolamiento falla, el equipo queda como estaba.
if ($Reemplazar -or -not (Test-Path $Credencial)) {
  if (-not $Url) { $Url = Read-Host 'URL de la API (https://...)' }
  if (-not $Codigo) { $Codigo = Read-Host 'Código de activación' }
  $enrolar = (Join-Path $PSScriptRoot 'agente.cjs'), 'enrolar', '--codigo', $Codigo, '--url', $Url, '--nombre', $Nombre
  if ($Reemplazar) { $enrolar += '--reemplazar' }
  & (Join-Path $PSScriptRoot 'node.exe') @enrolar | Out-Host
  if ($LASTEXITCODE -ne 0) {
    Write-Host 'No se instaló el servicio.' -ForegroundColor Red
    exit 1
  }
}

$winsw = Join-Path $Destino 'vitrina-edge.exe'
if (Get-Service $Servicio -ErrorAction SilentlyContinue) {
  Stop-Service $Servicio
  Invoke-Programa $winsw @('uninstall') 'No se pudo quitar la versión anterior del servicio.'
}

New-Item -ItemType Directory -Force $Destino | Out-Null
foreach ($archivo in $Archivos) { Copy-Item (Join-Path $PSScriptRoot $archivo) $Destino -Force }

Invoke-Programa $winsw @('install') 'No se pudo registrar el servicio.'
Invoke-Programa 'sc.exe' @('config', $Servicio, 'obj=', 'NT AUTHORITY\LocalService') 'No se pudo asignar la cuenta del servicio.'
Start-Service $Servicio
Write-Host 'Servicio «Vitrina Edge» instalado y en marcha.' -ForegroundColor Green
