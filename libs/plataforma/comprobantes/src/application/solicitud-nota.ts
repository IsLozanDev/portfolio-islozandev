import { huellaDeSolicitud } from '../domain/comprobante/huella-solicitud.js';
import type { TipoNotaComprobante } from '../domain/comprobante/tipo-comprobante.js';
import type { EmitirNotaComando } from './ports/comprobante.port.js';
import { lineaSolicitada, type LineaSolicitada } from './solicitud-emision.js';

/** El comando de la nota con sus montos ya parseados; `huella` identifica su contenido. */
export interface SolicitudNota {
  tipo: TipoNotaComprobante;
  comando: EmitirNotaComando;
  /** null si el llamador no envió líneas (las NC 01, 02 y 06 copian las del origen). */
  lineas: LineaSolicitada[] | null;
  motivo: string;
  huella: string;
}

/** Montos con su escala y opcionales en null: «100» y «100.00» dan la misma huella. */
function huellaDe(tipo: TipoNotaComprobante, comando: EmitirNotaComando, lineas: LineaSolicitada[] | null, motivo: string): string {
  return huellaDeSolicitud({
    tipo,
    comprobanteOrigenId: comando.comprobanteOrigenId,
    tipoNota: comando.tipoNota,
    motivo,
    serie: comando.serie ?? null,
    lineas: lineas?.map((linea) => ({ ...linea, cantidad: linea.cantidad.aTexto(), valorUnitario: linea.valorUnitario.aTexto() })) ?? null,
    moneda: comando.moneda ?? null,
    origen: comando.origen ? { ...comando.origen } : null,
  });
}

/** DatosComprobanteInvalidosError (400) si un monto no tiene formato. El motivo se valida al preparar la nota. */
export function normalizarSolicitudNota(tipo: TipoNotaComprobante, comando: EmitirNotaComando): SolicitudNota {
  const lineas = comando.lineas === undefined ? null : comando.lineas.map(lineaSolicitada);
  const motivo = comando.motivo.trim();
  return { tipo, comando, lineas, motivo, huella: huellaDe(tipo, comando, lineas, motivo) };
}
