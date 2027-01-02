import type { Protector } from '../credencial/protector.js';
import { ejecutarComando, programaDelSistema } from './ejecutar-comando.js';

const POWERSHELL = programaDelSistema('WindowsPowerShell', 'v1.0', 'powershell.exe');

type OperacionDpapi = 'Protect' | 'Unprotect';

/** A nivel de equipo: cifra un administrador al enrolar y descifra la cuenta del servicio. Los permisos de la carpeta hacen el resto. */
const guion = (operacion: OperacionDpapi) =>
  [
    "$ErrorActionPreference = 'Stop'",
    'Add-Type -AssemblyName System.Security',
    '$entrada = [Convert]::FromBase64String([Console]::In.ReadToEnd())',
    `$salida = [Security.Cryptography.ProtectedData]::${operacion}($entrada, $null, 'LocalMachine')`,
    '[Console]::Out.Write([Convert]::ToBase64String($salida))',
  ].join('; ');

const transformar = (operacion: OperacionDpapi, base64: string) =>
  ejecutarComando(POWERSHELL, ['-NoProfile', '-NonInteractive', '-Command', guion(operacion)], base64);

export class ProtectorDpapi implements Protector {
  cifrar(texto: string): Promise<string> {
    return transformar('Protect', Buffer.from(texto, 'utf8').toString('base64'));
  }

  async descifrar(cifrado: string): Promise<string> {
    return Buffer.from(await transformar('Unprotect', cifrado), 'base64').toString('utf8');
  }
}
