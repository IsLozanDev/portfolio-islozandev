import { mkdir } from 'node:fs/promises';
import { ErrorAgente } from '../errores.js';
import { ejecutarComando, programaDelSistema } from './ejecutar-comando.js';

const ICACLS = programaDelSistema('icacls.exe');
/** Por su SID: el nombre de la cuenta cambia con el idioma de Windows. */
const ADMINISTRADORES = '*S-1-5-32-544';
const SYSTEM = '*S-1-5-18';
const SERVICIO_LOCAL = '*S-1-5-19';
const CON_HERENCIA = '(OI)(CI)';

/**
 * Deja la carpeta solo para Administradores, SYSTEM y la cuenta del servicio, que lee la credencial y escribe sus logs.
 * Cualquier usuario puede crear carpetas en ProgramData: por eso primero se toma la propiedad y se borran los permisos previos.
 */
export async function protegerCarpeta(raiz: string, carpetaLogs: string): Promise<void> {
  await mkdir(carpetaLogs, { recursive: true });
  const pasos = [
    [raiz, '/setowner', ADMINISTRADORES, '/T', '/Q'],
    [raiz, '/reset', '/T', '/Q'],
    [raiz, '/inheritance:r', '/grant:r', `${ADMINISTRADORES}:${CON_HERENCIA}F`, `${SYSTEM}:${CON_HERENCIA}F`, `${SERVICIO_LOCAL}:${CON_HERENCIA}RX`, '/Q'],
    [carpetaLogs, '/grant', `${SERVICIO_LOCAL}:${CON_HERENCIA}M`, '/Q'],
  ];
  try {
    for (const argumentos of pasos) await ejecutarComando(ICACLS, argumentos);
  } catch {
    throw new ErrorAgente('No se pudo proteger la carpeta de la credencial. Ejecuta el comando como administrador.');
  }
}
