import type { EstadoEnvioAsincrono } from '../../domain/envio-asincrono.js';
import type { CandidatoResumen } from '../../domain/resumen/item-resumen.js';
import type { ResumenDiario } from '../../domain/resumen/resumen-diario.js';

/** fe.resumen_diario y fe.resumen_item sobre la transacción activa y el tenant del contexto (spec 55). */
export interface RepositorioResumenes {
  /**
   * Bloquea la fila del emisor hasta el commit (FOR UPDATE): dos barridos o dos workers a la vez generan de a uno, y
   * el correlativo `MAX(n)+1` no se repite.
   */
  bloquearEmisor(emisorId: string): Promise<void>;
  /**
   * Boletas y notas de boleta en modo RESUMEN, PENDIENTE_ENVIO y sin ítem ADICIONAR (ADICIONAR), y bajas de boleta
   * SOLICITADA sin resumen ni ítem ANULAR (ANULAR); todo con fecha de emisión hasta `hasta`.
   */
  candidatos(emisorId: string, hasta: string): Promise<CandidatoResumen[]>;
  siguienteCorrelativo(emisorId: string, fechaGeneracion: string): Promise<number>;
  insertar(resumen: ResumenDiario): Promise<void>;
  porId(resumenId: string): Promise<ResumenDiario | null>;
  /** Ids del emisor en ese estado, del más antiguo al más reciente. */
  idsEnEstado(emisorId: string, estado: EstadoEnvioAsincrono): Promise<string[]>;
  /** Bloqueo optimista con la versión leída; si no, ConflictError. Los ítems no cambian. */
  actualizar(resumen: ResumenDiario, versionEsperada: number): Promise<void>;
}
