/** Ruta del canje, desde la raíz de la API. */
export const RUTA_ENROLAMIENTOS_EDGE = '/v1/edge/enrolamientos';

/** Llave pública EC P-256 en formato JWK, sin la parte privada (`d`). */
export interface LlavePublicaEdge {
  kty: 'EC';
  crv: 'P-256';
  x: string;
  y: string;
}

export interface SolicitudEnrolamiento {
  codigo: string;
  nombre_equipo: string;
  sistema_operativo: string;
  version_agente: string;
  llave_publica: LlavePublicaEdge;
}

export interface RespuestaEnrolamiento {
  agente_id: string;
  sucursal_nombre: string;
  hora_servidor: string;
}

/** Códigos de error del canje que el agente distingue. */
export const ERRORES_CANJE_EDGE = {
  codigoInvalido: 'CODIGO_INVALIDO',
  llaveInvalida: 'LLAVE_INVALIDA',
} as const;

/** Longitudes máximas que acepta la API: el agente recorta antes de enviar. */
export const LONGITUDES_AGENTE_EDGE = {
  nombreEquipo: 60,
  sistemaOperativo: 80,
  versionAgente: 20,
} as const;
