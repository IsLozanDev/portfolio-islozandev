import type { ComprobanteDelRegistro } from '../../domain/registro-ventas/fila-registro-ventas.js';
import type { Periodo } from '../../domain/registro-ventas/periodo.js';

export interface ConsultaRegistroVentas {
  empresaId: string;
  periodo: Periodo;
}

export interface ConteoRegistroVentas {
  /** ACEPTADO, ACEPTADO_CON_OBSERVACIONES y ANULADO: las filas del archivo. */
  incluidos: number;
  /** PENDIENTE_ENVIO y ENVIADO: quedan fuera y se cuentan en el «Resumen». */
  pendientes: number;
}

/** fe.comprobante del tenant del contexto, dentro de UnitOfWork.run (spec 119). */
export interface LecturaRegistroVentas {
  contar(consulta: ConsultaRegistroVentas): Promise<ConteoRegistroVentas>;
  /** Los incluidos por fecha, tipo, serie y número, en lotes por keyset: memoria acotada sin offset. */
  recorrer(consulta: ConsultaRegistroVentas, alLote: (comprobantes: ComprobanteDelRegistro[]) => Promise<void>): Promise<void>;
}
