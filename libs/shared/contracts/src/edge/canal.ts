/** Path de Socket.IO del canal entre el agente y la nube. Solo transporte WebSocket. */
export const RUTA_CANAL_EDGE = '/v1/edge/canal';
export const PROTOCOLO_CANAL_EDGE = 1;

/** Token que el agente firma con su llave en cada intento de conexión. */
export const TOKEN_CANAL_EDGE = {
  algoritmo: 'ES256',
  audiencia: 'plataforma-edge',
  vigenciaSegundos: 60,
} as const;

/** Lo que viaja en `handshake.auth`. */
export interface AutenticacionCanal {
  token: string;
  protocolo: typeof PROTOCOLO_CANAL_EDGE;
  version_agente: string;
  sistema_operativo: string;
}

export const ERRORES_CANAL_EDGE = ['TOKEN_INVALIDO', 'AGENTE_REVOCADO', 'AGENTE_SUSPENDIDO', 'PROTOCOLO_NO_SOPORTADO', 'NO_DISPONIBLE'] as const;
export type ErrorCanalEdge = (typeof ERRORES_CANAL_EDGE)[number];

/** `data` del `connect_error`. `hora_servidor` solo llega con TOKEN_INVALIDO: el agente corrige su reloj con ella. */
export interface RechazoCanal {
  codigo: ErrorCanalEdge;
  hora_servidor?: string;
}
