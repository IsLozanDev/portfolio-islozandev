import type { FormatoRepresentacion } from '../../domain/representacion/formato-representacion.js';

/** La fila de fe.representacion: el PDF guardado en ARC y la huella con que se generó. */
export interface RepresentacionGuardada {
  comprobanteId: string;
  formato: FormatoRepresentacion;
  huella: string;
  archivoId: string;
}

/** Del tenant del contexto. */
export interface RepositorioRepresentaciones {
  obtener(comprobanteId: string, formato: FormatoRepresentacion): Promise<RepresentacionGuardada | null>;
  /** Inserta o reemplaza la fila del comprobante y formato. */
  guardar(representacion: RepresentacionGuardada): Promise<void>;
}
