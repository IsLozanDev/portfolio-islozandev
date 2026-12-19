import { DataSource } from 'typeorm';
import { CatalogoEventosTypeOrm, ENTIDADES_EVT, RegistrarEsquemas, type RegistroEsquemas, type ResultadoRegistroEsquemas } from '@vitrina/plataforma/eventos';
import { DECLARACIONES_PLATAFORMA, InstantaneaEsquemasArchivo, RUTA_INSTANTANEA_ESQUEMAS } from '@vitrina/plataforma/eventos-arranque';
import { DomainError, type DeclaracionEvento } from '@vitrina/plataforma/kernel';
import type { Salida } from './manifiesto.cli.js';

const USO = 'Uso: eventos registrar [--verificar] [--remoto] | eventos instantanea';
const COMANDO_REGISTRAR = 'registrar';
const COMANDO_INSTANTANEA = 'instantanea';

export interface OpcionesEventosCli {
  /** Por defecto, las de las libs de plataforma. Las pruebas pasan las suyas. */
  declaraciones?: readonly DeclaracionEvento[];
  /** Por defecto, `esquemas-registrados.json` de `eventos-arranque`, desde la raíz del repositorio. */
  rutaInstantanea?: string;
}

/**
 * `pnpm eventos:registrar [--verificar] [--remoto]` vuelca las declaraciones de las libs a `sync.esquema_evento`;
 * `pnpm eventos:instantanea` agrega las versiones nuevas a la instantánea del repositorio (TR-RF-094, TR-RNF-117).
 * Devuelve el código de salida: 0 si registró o no había cambios, 1 si una declaración se rechaza o falla el destino
 * (el pipeline detiene el despliegue). Ninguno modifica una versión ya publicada.
 */
export async function eventosCli(args: readonly string[], env: NodeJS.ProcessEnv, salida: Salida, opciones: OpcionesEventosCli = {}): Promise<number> {
  const [comando] = args.filter((argumento) => !argumento.startsWith('--'));
  const declaraciones = opciones.declaraciones ?? DECLARACIONES_PLATAFORMA;
  if (comando === COMANDO_INSTANTANEA) {
    const instantanea = new InstantaneaEsquemasArchivo(opciones.rutaInstantanea ?? RUTA_INSTANTANEA_ESQUEMAS);
    return informar(salida, () => new RegistrarEsquemas(instantanea).ejecutar({ declaraciones }));
  }
  if (comando === COMANDO_REGISTRAR) return registrarEnLaBase(args, env, salida, declaraciones);
  salida.error(USO);
  return 1;
}

async function registrarEnLaBase(args: readonly string[], env: NodeJS.ProcessEnv, salida: Salida, declaraciones: readonly DeclaracionEvento[]): Promise<number> {
  // Mismo criterio que tools/migrar y manifiesto:aplicar: local con DATABASE_URL; Supabase solo con --remoto.
  const remoto = args.includes('--remoto');
  const variable = remoto ? 'DATABASE_MIGRATION_URL' : 'DATABASE_URL';
  const url = env[variable];
  if (!url) {
    salida.error(`Falta ${variable}. Copia .env.example a .env.`);
    return 1;
  }
  if (remoto) {
    const { host, pathname } = new URL(url);
    salida.log(`Destino remoto: ${host}${pathname}`);
  }

  const dataSource = new DataSource({ type: 'postgres', url, entities: ENTIDADES_EVT });
  // La conexión se abre al entrar a la transacción: sin ella, un error de conexión sale como cualquier otro.
  const registro: RegistroEsquemas = {
    transaccion: async (trabajo) => new CatalogoEventosTypeOrm(dataSource.isInitialized ? dataSource : await dataSource.initialize()).transaccion(trabajo),
  };
  try {
    return await informar(salida, () => new RegistrarEsquemas(registro).ejecutar({ declaraciones, soloVerificar: args.includes('--verificar') }));
  } finally {
    if (dataSource.isInitialized) await dataSource.destroy();
  }
}

async function informar(salida: Salida, registrar: () => Promise<ResultadoRegistroEsquemas>): Promise<number> {
  try {
    const { nuevas, sinCambio, soloVerificado } = await registrar();
    salida.log(JSON.stringify({ cambios: nuevas.length, nuevas, sin_cambio: sinCambio, solo_verificado: soloVerificado }));
    return 0;
  } catch (error) {
    // Sin stack ni la URL: el mensaje de dominio ya nombra el tipo, la versión, el campo y la regla.
    salida.error(error instanceof DomainError ? `${error.code}: ${error.message}` : `Error al registrar los esquemas de evento: ${(error as Error).message}`);
    return 1;
  }
}
