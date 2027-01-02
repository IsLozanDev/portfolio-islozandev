# Agente local «Vitrina Edge» (SPEC 132)

Servicio de Windows que conecta un equipo del local con la nube. Por ahora solo se enrola y mantiene el canal; la impresión y el cajón llegan con el spec 133.

## Requisitos

- Windows 10 u 11 de 64 bits y una cuenta de administrador. No hace falta instalar Node.
- Salida a internet por HTTPS (443) hacia la API. No se abren puertos de entrada.
- La URL **directa** de la API, por ejemplo `https://api.midominio.pe`. La dirección del admin en Vercel no sirve: sus rewrites no dejan pasar WebSocket.
- Un usuario con `plat.edge.enrolar` y segundo factor.

## Generar el paquete

`npx nx run edge-agente:empaquetar` deja el `.zip` en `apps/edge/dist/` y muestra su SHA-256. Las versiones y sumas de Node y WinSW están fijadas en `apps/edge/paquete/versiones.json`; si una descarga no coincide, el empaquetado falla.

## Instalar

1. En `plataforma-admin`, elegir la sucursal, abrir **Organización → Agentes locales** y pulsar «Generar código». Vence en 30 minutos y sirve una vez.
2. En el equipo, comparar el SHA-256 del `.zip` (`Get-FileHash .\vitrina-edge-*.zip`) y descomprimirlo completo.
3. Abrir PowerShell como administrador en esa carpeta y ejecutar:

   ```powershell
   powershell -ExecutionPolicy Bypass -File .\instalar.ps1
   ```

   Pide la URL de la API y el código. También se pueden pasar con `-Url`, `-Codigo` y `-Nombre` (por defecto, el nombre del equipo).
4. En la pantalla, el equipo aparece «En línea» en unos segundos.

El paquete no lleva firma de código. Si SmartScreen o el antivirus lo bloquean, comprobar primero el SHA-256; después, en *Propiedades* del `.zip`, marcar «Desbloquear» **antes** de descomprimirlo. No desactivar el antivirus: agregar una excepción solo para `C:\Program Files\Vitrina\Edge`.

## Revisar

| Qué | Cómo |
| --- | --- |
| Servicio | `Get-Service VitrinaEdge` (inicio automático, cuenta `LocalService`) |
| Logs | `C:\ProgramData\Vitrina\Edge\logs` (como administrador; rotan a los 5 MB y quedan cinco) |
| Credencial | `& 'C:\Program Files\Vitrina\Edge\node.exe' 'C:\Program Files\Vitrina\Edge\agente.cjs' estado` |
| Reiniciar | `Restart-Service VitrinaEdge` |

La credencial está en `C:\ProgramData\Vitrina\Edge`, cifrada con DPAPI para ese equipo y legible solo por administradores, el sistema y el servicio. Copiarla a otra máquina no sirve.

| Síntoma | Causa probable |
| --- | --- |
| «Código inválido o usado» | Venció, ya se usó o se generó otro después. Generar uno nuevo |
| «Fuera de línea» con el servicio en marcha | Sin internet, URL equivocada o un proxy que no deja pasar WebSocket. Se reconecta solo; la espera llega a 60 segundos |
| «Sin datos» | La API no llega a Redis. El equipo puede estar conectado |
| «Revocado» | El servicio sigue vivo pero no reintenta. Enrolar otra vez con `-Reemplazar` |

## Actualizar y volver a enrolar

- **Actualizar:** ejecutar `instalar.ps1` del paquete nuevo. Conserva la credencial y no pide código.
- **Cambiar de sucursal o volver tras una revocación:** generar un código en la sucursal correcta y ejecutar `instalar.ps1 -Reemplazar`. El agente anterior no se revoca solo: hacerlo desde la pantalla.

## Desinstalar

```powershell
powershell -ExecutionPolicy Bypass -File 'C:\Program Files\Vitrina\Edge\desinstalar.ps1'
```

Conserva la credencial y los logs para poder reinstalar; con `-BorrarCredencial` también los quita. Después, **revocar el agente en la pantalla**. Si el equipo se perdió o lo robaron, basta con revocarlo.
