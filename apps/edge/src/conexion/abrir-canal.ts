import { RUTA_CANAL_EDGE, type AutenticacionCanal, type RechazoCanal } from '@vitrina/shared/contracts';
import { io } from 'socket.io-client';

const LIMITE_CONEXION_MS = 20_000;
const MOTIVO_SIN_RESPUESTA = 'sin respuesta';
const MOTIVO_CIERRE = 'cierre del servicio';

/** Cómo terminó un intento. */
export type FinConexion =
  | { tipo: 'RECHAZADO'; rechazo: RechazoCanal }
  | { tipo: 'SIN_CONEXION'; motivo: string }
  | { tipo: 'CORTADO'; motivo: string; duracionMs: number };

export interface OpcionesCanal {
  url: string;
  autenticacion: AutenticacionCanal;
  alConectar: () => void;
  /** Al abortarse cierra el canal. */
  cierre: AbortSignal;
}

/**
 * Un solo intento: se resuelve cuando la conexión se rechaza, no se logra o se corta. La reconexión de socket.io-client queda
 * apagada, porque no vuelve a intentar tras un rechazo ni distingue sus motivos.
 */
export async function abrirCanal({ url, autenticacion, alConectar, cierre }: OpcionesCanal): Promise<FinConexion> {
  // El cierre pudo llegar mientras se firmaba el token: una señal ya abortada no avisa a sus oyentes.
  if (cierre.aborted) return { tipo: 'SIN_CONEXION', motivo: MOTIVO_CIERRE };

  const socket = io(url, { path: RUTA_CANAL_EDGE, transports: ['websocket'], reconnection: false, forceNew: true, auth: { ...autenticacion } });
  const fin = new AbortController();
  return new Promise<FinConexion>((resolver) => {
    let conectadoEn = 0;
    const sinRespuesta = setTimeout(() => resolver({ tipo: 'SIN_CONEXION', motivo: MOTIVO_SIN_RESPUESTA }), LIMITE_CONEXION_MS);
    cierre.addEventListener('abort', () => resolver({ tipo: 'SIN_CONEXION', motivo: MOTIVO_CIERRE }), { signal: fin.signal });
    socket.once('connect', () => {
      clearTimeout(sinRespuesta);
      conectadoEn = performance.now();
      alConectar();
    });
    socket.once('disconnect', (motivo) => resolver({ tipo: 'CORTADO', motivo, duracionMs: performance.now() - conectadoEn }));
    socket.once('connect_error', (error: Error & { data?: RechazoCanal }) => {
      clearTimeout(sinRespuesta);
      resolver(error.data?.codigo ? { tipo: 'RECHAZADO', rechazo: error.data } : { tipo: 'SIN_CONEXION', motivo: error.message });
    });
  }).finally(() => {
    fin.abort();
    socket.close();
  });
}
