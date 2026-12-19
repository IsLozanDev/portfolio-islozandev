import { readFile } from 'node:fs/promises';
import { DataSource } from 'typeorm';
import { CatalogoEventosTypeOrm, ENTIDADES_EVT, RegistrarEsquemas, type ResultadoRegistroEsquemas } from '@vitrina/plataforma/eventos';
import { DomainError, type DeclaracionEvento } from '@vitrina/plataforma/kernel';
import { uuidV7 } from '@vitrina/plataforma/kernel-infra';
import {
  DefinicionesRepositorioTypeOrm,
  ENTIDADES_CFG,
  RegistrarDefiniciones,
  ValidadorEsquemaAjv,
  type EntradaDefiniciones,
  type RepositorioDefiniciones,
  type ResumenDefiniciones,
} from '@vitrina/plataforma/parametros';
import {
  DefinicionesReporteRepositorioTypeOrm,
  ENTIDADES_REP,
  InspectorVistasSql,
  RegistrarDefinicionesReporte,
  type EntradaDefinicionesReporte,
  type ResumenReportes,
} from '@vitrina/plataforma/reportes';
import { AplicarManifiesto, ManifiestoRepositorioTypeOrm, type RepositorioManifiestos } from '@vitrina/plataforma/seguridad';

const SIN_CAMBIOS_PARAMETROS: ResumenDefiniciones = { insertadas: 0, actualizadas: 0, obsoletas: 0, reactivadas: 0 };
const SIN_CAMBIOS_REPORTES: ResumenReportes = { creados: 0, actualizados: 0, desactivados: 0, sinCambios: 0 };
const SIN_CAMBIOS_EVENTOS: ResultadoRegistroEsquemas = { nuevas: [], sinCambio: 0, soloVerificado: false };

export interface Salida {
  log(mensaje: string): void;
  error(mensaje: string): void;
}

/**
 * `pnpm manifiesto:aplicar <archivo.json> [--remoto]` (TR-RF-008, TR-RF-030, TR-RF-096 y TR-RF-094). Devuelve el código de salida: 0 si
 * aplicó o no había cambios, 1 si el manifiesto es inválido o falla la base (el pipeline detiene el
 * despliegue). La conexión se abre recién después de validar: un manifiesto inválido no toca la base.
 */
export async function aplicarManifiestoCli(args: readonly string[], env: NodeJS.ProcessEnv, salida: Salida): Promise<number> {
  const remoto = args.includes('--remoto');
  const [ruta] = args.filter((a) => !a.startsWith('--'));
  if (!ruta) {
    salida.error('Uso: manifiesto:aplicar <archivo.json> [--remoto]');
    return 1;
  }
  // Mismo criterio que tools/migrar: local con DATABASE_URL; Supabase solo con --remoto. Escribe catálogo
  // global y roles predefinidos, así que hace falta una conexión dueña de las tablas.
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

  let json: unknown;
  try {
    json = JSON.parse(await readFile(ruta, 'utf8'));
  } catch (error) {
    salida.error(`No se pudo leer ${ruta}: ${(error as Error).message}`);
    return 1;
  }

  const dataSource = new DataSource({ type: 'postgres', url, entities: [...ENTIDADES_CFG, ...ENTIDADES_REP, ...ENTIDADES_EVT] });
  const conectar = async (): Promise<DataSource> => (dataSource.isInitialized ? dataSource : dataSource.initialize());
  const repositorio: RepositorioManifiestos = {
    transaccion: async (trabajo) => new ManifiestoRepositorioTypeOrm(await conectar(), { next: uuidV7 }).transaccion(trabajo),
  };
  const definiciones: RepositorioDefiniciones = {
    transaccion: async (trabajo) => new DefinicionesRepositorioTypeOrm(await conectar()).transaccion(trabajo),
  };
  const registrar = new RegistrarDefiniciones(definiciones, new ValidadorEsquemaAjv());
  const registrarReportes = new RegistrarDefinicionesReporte(
    { transaccion: async (trabajo) => new DefinicionesReporteRepositorioTypeOrm(await conectar()).transaccion(trabajo) },
    { estructuraDe: async (vista) => new InspectorVistasSql(await conectar()).estructuraDe(vista) },
  );
  const registrarEventos = new RegistrarEsquemas({ transaccion: async (trabajo) => new CatalogoEventosTypeOrm(await conectar()).transaccion(trabajo) });
  const entrada = entradaParametros(json);
  const entradaDeReportes = entradaReportes(json);
  try {
    // Parámetros y forma de los reportes se validan antes de tocar seg: uno inválido rechaza todo el manifiesto (TR-CA-079).
    if (entrada) registrar.validar(entrada);
    if (entradaDeReportes) registrarReportes.validar(entradaDeReportes);
    const resultado = await new AplicarManifiesto(repositorio).ejecutar(json);
    // Transacción propia después de seg (cfg.parametro_def apunta a seg.producto). Repetir el CLI completa.
    const parametros = entrada ? await registrar.ejecutar(entrada) : SIN_CAMBIOS_PARAMETROS;
    // Las vistas se revisan contra la base: si una falla no se registra ningún reporte y el CLI sale con 1 (TR-CA-236).
    const reportes = entradaDeReportes ? await registrarReportes.ejecutar(entradaDeReportes) : SIN_CAMBIOS_REPORTES;
    // Spec 72: la forma ya la validó AplicarManifiesto. Una versión incompatible o cambiada no registra ningún evento y el CLI sale con 1.
    const declaraciones = declaracionesDeEventos(json);
    const eventos = declaraciones.length > 0 ? await registrarEventos.ejecutar({ declaraciones }) : SIN_CAMBIOS_EVENTOS;
    salida.log(JSON.stringify({ ...resultado, parametros, reportes, eventos: { nuevas: eventos.nuevas, sin_cambio: eventos.sinCambio } }));
    return 0;
  } catch (error) {
    // Sin stack ni la URL: el mensaje de dominio ya nombra lo inválido (TR-CA-024).
    salida.error(error instanceof DomainError ? `${error.code}: ${error.message}` : `Error al aplicar el manifiesto: ${(error as Error).message}`);
    return 1;
  } finally {
    if (dataSource.isInitialized) await dataSource.destroy();
  }
}

/** Sin producto o sin arreglo de parámetros no hay nada que validar aquí: AplicarManifiesto informa el error. */
function entradaParametros(json: unknown): EntradaDefiniciones | null {
  const raiz = json as Record<string, unknown> | null;
  if (typeof raiz?.producto_codigo !== 'string' || !Array.isArray(raiz.parametros)) return null;
  return { productoCodigo: raiz.producto_codigo, parametros: raiz.parametros };
}

interface EventoDeManifiesto {
  tipo: string;
  schema_version: number;
  esquema: object;
  publico?: boolean;
}

/** Sección opcional `eventos` de un producto externo: el productor es el producto del manifiesto. */
function declaracionesDeEventos(json: unknown): DeclaracionEvento[] {
  const { producto_codigo: productor, eventos = [] } = json as { producto_codigo: string; eventos?: EventoDeManifiesto[] };
  return eventos.map(({ tipo, schema_version: version, esquema, publico = false }) => ({ tipo, version, esquema, productor, publico }));
}

/** Como entradaParametros; los permisos del mismo manifiesto son los que un reporte puede exigir. */
function entradaReportes(json: unknown): EntradaDefinicionesReporte | null {
  const raiz = json as Record<string, unknown> | null;
  if (typeof raiz?.producto_codigo !== 'string' || typeof raiz.version !== 'string' || !Array.isArray(raiz.reportes)) return null;
  const permisos = Array.isArray(raiz.permisos) ? (raiz.permisos as { codigo?: unknown }[]) : [];
  const permisosDeclarados = permisos.map((permiso) => permiso?.codigo).filter((codigo): codigo is string => typeof codigo === 'string');
  return { productoCodigo: raiz.producto_codigo, version: raiz.version, permisosDeclarados, reportes: raiz.reportes };
}
