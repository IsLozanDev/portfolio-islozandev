import { z } from 'zod';
import { MODO_ARRANQUE_POR_DEFECTO, MODOS_ARRANQUE_ESQUEMAS } from '../application/modo-arranque.js';

// `VARIABLE=` en un .env llega como texto vacío: cuenta como no configurada.
const modoArranque = z.preprocess((valor) => (valor === '' ? undefined : valor), z.enum(MODOS_ARRANQUE_ESQUEMAS).default(MODO_ARRANQUE_POR_DEFECTO));

/**
 * Variables de TR-EVT que validan igual apps/api y apps/worker (spec 72). `estricto`: el proceso no arranca si una
 * declaración no está idéntica en `sync.esquema_evento`. `aviso`: arranca y deja el error en el log.
 */
export const camposEntornoEventos = {
  EVT_ESQUEMAS_ARRANQUE: modoArranque,
};
