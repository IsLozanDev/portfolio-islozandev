import type { ResultadoPse } from '../../../domain/respuesta-pse.js';

/** Lo que puede dar el `statusCode` de `getStatusCdr` cuando la respuesta no trae el CDR. */
export type ResultadoConsultaSunat = Extract<ResultadoPse, 'ACEPTADO' | 'RECHAZADO' | 'NO_EXISTE' | 'ERROR_TECNICO'>;

/**
 * `statusCode` de `getStatusCdr` (billConsultService). Confirmados con fuentes públicas: el endpoint, la operación y
 * `0001` (existe y está aceptado). El resto sigue la tabla de `getStatus` del manual del programador de SUNAT y queda
 * por confirmar contra el manual vigente en el primer humo en PRODUCCION (pendientes de staging, spec 56b).
 * Con el CDR en `content`, manda el CDR (lectura-cdr.ts), no este código.
 */
export const CODIGOS_CONSULTA_SUNAT: Readonly<Record<string, ResultadoConsultaSunat>> = {
  '0001': 'ACEPTADO', // El comprobante existe y está aceptado
  '0002': 'RECHAZADO', // El comprobante existe pero está rechazado
  '0003': 'ACEPTADO', // El comprobante existe pero está de baja: fue aceptado; la baja es del spec 55
  '0011': 'NO_EXISTE', // El comprobante de pago electrónico no existe
};

/** Un código desconocido o de formato (RUC, serie, tipo) es técnico: el comprobante sigue en el calendario. */
export function resultadoDeConsulta(codigo: string): ResultadoConsultaSunat {
  return CODIGOS_CONSULTA_SUNAT[codigo] ?? 'ERROR_TECNICO';
}
