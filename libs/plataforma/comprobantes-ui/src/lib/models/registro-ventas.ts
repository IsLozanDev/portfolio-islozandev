export const FORMATOS_REGISTRO_VENTAS = {
  xlsx: 'XLSX',
  sireTxt: 'SIRE_TXT',
} as const;

export type FormatoRegistroVentas = (typeof FORMATOS_REGISTRO_VENTAS)[keyof typeof FORMATOS_REGISTRO_VENTAS];

/** Parámetros de `GET /v1/fe/registro-ventas` (spec 119). `periodo` es `AAAA-MM`. */
export interface SolicitudRegistroVentas {
  empresaId: string;
  periodo: string;
  formato: FormatoRegistroVentas;
}

/** Códigos de `GET /v1/fe/registro-ventas` con texto propio en el panel. */
export const CODIGOS_ERROR_REGISTRO_VENTAS = {
  exportacionDemasiadoGrande: 'EXPORTACION_DEMASIADO_GRANDE',
  auditoriaNoDisponible: 'AUDITORIA_NO_DISPONIBLE',
  periodoInvalido: 'PERIODO_INVALIDO',
  empresaNoEncontrada: 'EMPRESA_NO_ENCONTRADA',
  emisorNoEncontrado: 'EMISOR_NO_ENCONTRADO',
} as const;
