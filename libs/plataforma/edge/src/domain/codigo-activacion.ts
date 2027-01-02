import { createHash, randomInt } from 'node:crypto';

/** Sin 0, 1, I, L ni O, que se confunden al leerlos en voz alta o copiarlos a mano. */
export const ALFABETO_CODIGO = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
export const LONGITUD_CODIGO = 8;
export const VIGENCIA_CODIGO_MINUTOS = 30;

const MILISEGUNDOS_POR_MINUTO = 60_000;
const SEPARADORES = /[\s-]/g;

export interface CodigoActivacion {
  id: string;
  tenantId: string;
  sucursalId: string;
  codigoHash: string;
  generadoPor: string;
  generadoEn: Date;
  venceEn: Date;
  usadoEn: Date | null;
  agenteId: string | null;
  anuladoEn: Date | null;
}

export interface DatosCodigoNuevo {
  id: string;
  tenantId: string;
  sucursalId: string;
  /** En claro: solo se guarda su hash. */
  texto: string;
  actor: string;
  ahora: Date;
}

export function generarTextoCodigo(): string {
  return Array.from({ length: LONGITUD_CODIGO }, () => ALFABETO_CODIGO[randomInt(ALFABETO_CODIGO.length)]).join('');
}

/** Lo que se guarda y se busca: el código en claro nunca llega a la base. Acepta minúsculas, espacios y guiones. */
export function hashDeCodigo(texto: string): string {
  return createHash('sha256').update(texto.replace(SEPARADORES, '').toUpperCase()).digest('hex');
}

export function crearCodigoActivacion(datos: DatosCodigoNuevo): CodigoActivacion {
  return {
    id: datos.id,
    tenantId: datos.tenantId,
    sucursalId: datos.sucursalId,
    codigoHash: hashDeCodigo(datos.texto),
    generadoPor: datos.actor,
    generadoEn: datos.ahora,
    venceEn: new Date(datos.ahora.getTime() + VIGENCIA_CODIGO_MINUTOS * MILISEGUNDOS_POR_MINUTO),
    usadoEn: null,
    agenteId: null,
    anuladoEn: null,
  };
}

/** Sin usar, sin anular y sin vencer. */
export function esCanjeable(codigo: CodigoActivacion, ahora: Date): boolean {
  return codigo.usadoEn === null && codigo.anuladoEn === null && codigo.venceEn.getTime() > ahora.getTime();
}
