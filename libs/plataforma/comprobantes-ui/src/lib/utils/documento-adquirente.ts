import type { AdquirenteMonitor } from '../models/comprobante-monitor';
import { MENSAJES_MONITOR } from '../models/mensajes-monitor';

/** Código interno de TIPO_DOC_IDENTIDAD de los clientes varios: no identifica a nadie, como en el PDF. */
const TIPO_DOCUMENTO_SIN_DOCUMENTO = 'DOC_0';

/** «RUC 20131312955», o «Sin documento» para clientes varios. */
export function documentoDelAdquirente(adquirente: Pick<AdquirenteMonitor, 'tipoDocumento' | 'numero'>): string {
  if (adquirente.tipoDocumento === TIPO_DOCUMENTO_SIN_DOCUMENTO) return MENSAJES_MONITOR.sinDocumento;
  return `${adquirente.tipoDocumento} ${adquirente.numero}`;
}
