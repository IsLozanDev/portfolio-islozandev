import { createHash } from 'node:crypto';

/** Espacio de nombres UUID propio de las entregas de FE: sus claves no chocan con las de otros componentes en NOT. */
const ESPACIO_ENTREGAS_FE = '5f9e2c41-7d3a-4b8e-9c06-2a1f8e5d7b39';
const ALGORITMO_UUID_V5 = 'sha1';
const BYTES_UUID = 16;
const POSICION_VERSION = 6;
const POSICION_VARIANTE = 8;
const MASCARA_VERSION = 0x0f;
const VERSION_5 = 0x50;
const MASCARA_VARIANTE = 0x3f;
const VARIANTE_RFC_9562 = 0x80;
const SEPARADOR = '|';
const PREFIJO_AUTOMATICA = 'cpe.aceptado';
const PREFIJO_MANUAL = 'reenvio';
/** Largos de los grupos del UUID en caracteres hexadecimales. */
const GRUPOS_UUID = [8, 4, 4, 4, 12];

/** Clave de idempotencia en NOT de la entrega automática de un `cpe.aceptado`: el mismo evento, el mismo mensaje. */
export function claveDeEntrega(eventId: string): string {
  return uuidV5([PREFIJO_AUTOMATICA, eventId].join(SEPARADOR));
}

/**
 * Clave en NOT del reenvío manual: la `Idempotency-Key` del pedido junto con el comprobante, para que una clave
 * reusada en otro comprobante no devuelva el mensaje de este.
 */
export function claveDeReenvio(comprobanteId: string, claveIdempotencia: string): string {
  return uuidV5([PREFIJO_MANUAL, comprobanteId, claveIdempotencia.toLowerCase()].join(SEPARADOR));
}

/** RFC 9562, versión 5: SHA-1 del espacio de nombres y del nombre. */
function uuidV5(nombre: string): string {
  const espacio = Buffer.from(ESPACIO_ENTREGAS_FE.replaceAll('-', ''), 'hex');
  const bytes = createHash(ALGORITMO_UUID_V5).update(espacio).update(nombre, 'utf8').digest().subarray(0, BYTES_UUID);
  bytes[POSICION_VERSION] = (bytes[POSICION_VERSION] & MASCARA_VERSION) | VERSION_5;
  bytes[POSICION_VARIANTE] = (bytes[POSICION_VARIANTE] & MASCARA_VARIANTE) | VARIANTE_RFC_9562;
  return formatoUuid(bytes.toString('hex'));
}

function formatoUuid(hexadecimal: string): string {
  const grupos: string[] = [];
  let inicio = 0;
  for (const largo of GRUPOS_UUID) {
    grupos.push(hexadecimal.slice(inicio, inicio + largo));
    inicio += largo;
  }
  return grupos.join('-');
}
