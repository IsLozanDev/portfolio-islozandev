import { ESTADO_INICIAL_COMPROBANTE, type ModoEnvio } from '../comprobante/tipo-comprobante.js';
import { ComprobanteNoReenviableError, ComprobanteRechazadoNoReenviableError } from '../errores.js';

const ESTADO_RECHAZADO = 'RECHAZADO';
const MODO_REENVIABLE: ModoEnvio = 'INDIVIDUAL';

export interface ComprobanteReenviable {
  estado: string;
  modoEnvio: string;
}

/**
 * Reenvío manual del monitor (spec 57): solo un PENDIENTE_ENVIO de envío individual, también si pasó el plazo (SUNAT
 * decide si lo acepta). Un RECHAZADO no se reenvía (TR-CA-160); los del resumen diario los envía el spec 55.
 */
export function verificarReenviable({ estado, modoEnvio }: ComprobanteReenviable): void {
  if (estado === ESTADO_RECHAZADO) throw new ComprobanteRechazadoNoReenviableError();
  if (estado !== ESTADO_INICIAL_COMPROBANTE || modoEnvio !== MODO_REENVIABLE) throw new ComprobanteNoReenviableError(estado, modoEnvio);
}
