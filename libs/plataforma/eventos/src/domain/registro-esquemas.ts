import type { DeclaracionEvento } from '@vitrina/plataforma/kernel';
import { textoCanonico, verificarCompatibilidad, VERSIONES_ANTERIORES_COMPARADAS, type RupturaCompatibilidad } from './compatibilidad-esquemas.js';

export const DECISIONES_REGISTRO = {
  sinCambio: 'SIN_CAMBIO',
  nueva: 'NUEVA',
  difiere: 'DIFIERE',
  huecoDeVersion: 'HUECO_DE_VERSION',
  incompatible: 'INCOMPATIBLE',
} as const;

export type DecisionRegistro = (typeof DECISIONES_REGISTRO)[keyof typeof DECISIONES_REGISTRO];

const DECISIONES_ACEPTADAS: readonly DecisionRegistro[] = [DECISIONES_REGISTRO.sinCambio, DECISIONES_REGISTRO.nueva];
const PRIMERA_VERSION = 1;

export interface RupturaContraVersion extends RupturaCompatibilidad {
  /** Versión anterior con la que la nueva deja de ser compatible. */
  contraVersion: number;
}

export interface ResultadoDeclaracion {
  declaracion: DeclaracionEvento;
  decision: DecisionRegistro;
  /** Solo con `INCOMPATIBLE`. */
  rupturas: RupturaContraVersion[];
}

/** `cita.creada@3`: identifica una versión de un tipo en mensajes y comparaciones. */
export function claveDeclaracion({ tipo, version }: Pick<DeclaracionEvento, 'tipo' | 'version'>): string {
  return `${tipo}@${version}`;
}

/** Una versión registrada es inmutable: esquema, productor y marca de público deben coincidir. */
export function mismaDeclaracion(una: DeclaracionEvento, otra: DeclaracionEvento): boolean {
  return (
    una.tipo === otra.tipo &&
    una.version === otra.version &&
    una.productor === otra.productor &&
    una.publico === otra.publico &&
    textoCanonico(una.esquema) === textoCanonico(otra.esquema)
  );
}

/** Qué hacer con una declaración frente a las versiones ya registradas de su tipo. */
export function decidirRegistro(declaracion: DeclaracionEvento, registradasDelTipo: readonly DeclaracionEvento[]): ResultadoDeclaracion {
  const resultado = (decision: DecisionRegistro, rupturas: RupturaContraVersion[] = []): ResultadoDeclaracion => ({ declaracion, decision, rupturas });

  const registrada = registradasDelTipo.find(({ version }) => version === declaracion.version);
  if (registrada) return resultado(mismaDeclaracion(registrada, declaracion) ? DECISIONES_REGISTRO.sinCambio : DECISIONES_REGISTRO.difiere);

  const ultimaVersion = Math.max(PRIMERA_VERSION - 1, ...registradasDelTipo.map(({ version }) => version));
  if (declaracion.version !== ultimaVersion + 1) return resultado(DECISIONES_REGISTRO.huecoDeVersion);

  const rupturas = registradasDelTipo
    .filter(({ version }) => version >= declaracion.version - VERSIONES_ANTERIORES_COMPARADAS)
    .flatMap((anterior) => verificarCompatibilidad(anterior.esquema, declaracion.esquema).map((ruptura) => ({ ...ruptura, contraVersion: anterior.version })));
  return rupturas.length > 0 ? resultado(DECISIONES_REGISTRO.incompatible, rupturas) : resultado(DECISIONES_REGISTRO.nueva);
}

/**
 * Decide un lote completo. Las declaraciones se recorren por tipo y versión, y cada versión aceptada cuenta
 * como registrada para las siguientes del lote (v2 y v3 del mismo tipo en un solo manifiesto).
 */
export function planificarRegistro(declaraciones: readonly DeclaracionEvento[], registradas: readonly DeclaracionEvento[]): ResultadoDeclaracion[] {
  const conocidasPorTipo = new Map<string, DeclaracionEvento[]>();
  for (const registrada of registradas) conocidasPorTipo.set(registrada.tipo, [...(conocidasPorTipo.get(registrada.tipo) ?? []), registrada]);

  return ordenarDeclaraciones(declaraciones).map((declaracion) => {
    const conocidas = conocidasPorTipo.get(declaracion.tipo) ?? [];
    const resultado = decidirRegistro(declaracion, conocidas);
    if (resultado.decision === DECISIONES_REGISTRO.nueva) conocidasPorTipo.set(declaracion.tipo, [...conocidas, declaracion]);
    return resultado;
  });
}

export function esRechazo({ decision }: ResultadoDeclaracion): boolean {
  return !DECISIONES_ACEPTADAS.includes(decision);
}

/** `cita.creada@3 INCOMPATIBLE: profesional_id CAMPO_OBLIGATORIO_ELIMINADO (contra v2)`. Sin valores del esquema. */
export function describirRechazo({ declaracion, decision, rupturas }: ResultadoDeclaracion): string {
  const encabezado = `${claveDeclaracion(declaracion)} ${decision}`;
  if (rupturas.length === 0) return encabezado;
  return `${encabezado}: ${rupturas.map(({ ruta, regla, contraVersion }) => `${ruta} ${regla} (contra v${contraVersion})`).join(', ')}`;
}

/** Por tipo y, dentro del tipo, de la versión más antigua a la vigente. */
export function ordenarDeclaraciones<T extends DeclaracionEvento>(declaraciones: readonly T[]): T[] {
  return [...declaraciones].sort((una, otra) => {
    if (una.tipo !== otra.tipo) return una.tipo < otra.tipo ? -1 : 1;
    return una.version - otra.version;
  });
}
