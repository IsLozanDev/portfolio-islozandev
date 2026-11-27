import { createHash } from 'node:crypto';
import type { EstadoComprobante } from '../comprobante/tipo-comprobante.js';
import { ComprobanteRechazadoError } from '../errores.js';

/** Sube cuando cambia el dibujo: lo ya guardado se regenera en el siguiente pedido. */
export const VERSION_PLANTILLA_REPRESENTACION = 1;

const SEPARADOR_HUELLA = '|';
const SIN_HASH = '';
/** PENDIENTE_ENVIO y ENVIADO se imprimen igual: un cambio entre ellos no regenera. */
const SIN_RESPUESTA = 'SIN_RESPUESTA';
const ESTADOS_SIN_RESPUESTA: readonly EstadoComprobante[] = ['PENDIENTE_ENVIO', 'ENVIADO'];
const ESTADO_NO_IMPRIMIBLE: EstadoComprobante = 'RECHAZADO';

/** Un comprobante rechazado no vale ante SUNAT: no se imprime. */
export function exigirImprimible(estado: EstadoComprobante): void {
  if (estado === ESTADO_NO_IMPRIMIBLE) throw new ComprobanteRechazadoError();
}

function estadoImpreso(estado: EstadoComprobante): string {
  return ESTADOS_SIN_RESPUESTA.includes(estado) ? SIN_RESPUESTA : estado;
}

/** SHA-256 (hex) de estado impreso, hash y versión de la plantilla: si no cambia, sirve el PDF guardado. */
export function huellaRepresentacion(estado: EstadoComprobante, hash: string | null): string {
  const contenido = [estadoImpreso(estado), hash ?? SIN_HASH, VERSION_PLANTILLA_REPRESENTACION].join(SEPARADOR_HUELLA);
  return createHash('sha256').update(contenido).digest('hex');
}
