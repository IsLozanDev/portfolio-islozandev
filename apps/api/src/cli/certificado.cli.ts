import { readFile } from 'node:fs/promises';
import { LectorCertificadoForge, RevisarCertificado, type CertificadoRevisado } from '@vitrina/plataforma/comprobantes';
import { DomainError, type Clock } from '@vitrina/plataforma/kernel';
import { SystemClock } from '@vitrina/plataforma/kernel-infra';
import { fechaCalendarioDe } from '@vitrina/plataforma/org';
import type { Salida } from './manifiesto.cli.js';

const USO = 'Uso: fe:certificado:revisar <ruta del .pfx> <RUC>';
const VARIABLE_CLAVE = 'FE_CERTIFICADO_CLAVE';
const ERROR_LECTURA = 'ARCHIVO_NO_LEIDO: No se pudo leer el archivo indicado';
const ERROR_INESPERADO = 'ERROR_INESPERADO: No se pudo revisar el certificado';

/**
 * `pnpm fe:certificado:revisar <ruta> <RUC>` (SP-20): dice si el .pfx sirve para ese RUC. Devuelve 0 si sirve y 1 si no.
 * La clave va por entorno para que no quede en el historial. Ni la clave ni la ruta salen en los mensajes.
 */
export async function certificadoCli(args: readonly string[], env: NodeJS.ProcessEnv, salida: Salida, reloj: Clock = new SystemClock()): Promise<number> {
  const [ruta, ruc, ...sobrantes] = args;
  if (!ruta || !ruc || sobrantes.length > 0) {
    salida.error(USO);
    return 1;
  }
  const clave = env[VARIABLE_CLAVE];
  if (!clave) {
    salida.error(`Define ${VARIABLE_CLAVE} con la clave del certificado.`);
    return 1;
  }
  const pfx = await leerArchivo(ruta);
  if (!pfx) {
    salida.error(ERROR_LECTURA);
    return 1;
  }
  try {
    const revisado = new RevisarCertificado(new LectorCertificadoForge(), reloj).ejecutar({ pfx, clave, ruc });
    mostrarCertificado(revisado, salida);
    return 0;
  } catch (error) {
    salida.error(error instanceof DomainError ? `${error.code}: ${error.message}` : ERROR_INESPERADO);
    return 1;
  }
}

function mostrarCertificado(revisado: CertificadoRevisado, salida: Salida): void {
  salida.log(`RUC: ${revisado.ruc}`);
  salida.log(`Vence: ${fechaCalendarioDe(revisado.venceEn)}`);
  salida.log(`Días restantes: ${revisado.diasRestantes}`);
  salida.log(`Huella SHA-256: ${revisado.huellaSha256}`);
}

/** El error de Node lleva la ruta en el mensaje: no se propaga. */
async function leerArchivo(ruta: string): Promise<Uint8Array | null> {
  try {
    return await readFile(ruta);
  } catch {
    return null;
  }
}
