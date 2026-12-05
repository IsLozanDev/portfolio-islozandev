import type { DefinicionReporte } from '../../domain/definicion-reporte.js';
import type { CondicionFiltro } from '../../domain/filtro-reporte.js';

/** Todo lo que acota la consulta: el tenant del contexto, la sucursal del alcance y los filtros ya interpretados. */
export interface ConsultaReporte {
  definicion: DefinicionReporte;
  tenantId: string;
  /** null: todas las sucursales del tenant. */
  sucursalId: string | null;
  condiciones: readonly CondicionFiltro[];
}

export interface Pagina {
  pagina: number;
  tamano: number;
}

/**
 * Valores de una fila por nombre de columna. NUMERO y MONEDA como texto decimal exacto, FECHA como AAAA-MM-DD y
 * FECHA_HORA en ISO 8601.
 */
export type FilaReporte = Record<string, string | number | boolean | null>;

/** Suma por columna con total, como texto decimal exacto, sobre todo el filtro. */
export type TotalesReporte = Record<string, string>;

/** Ejecución sobre la vista de la definición, dentro de la UnitOfWork del caso de uso (con app.tenant_id fijado). */
export interface MotorReportes {
  contar(consulta: ConsultaReporte): Promise<number>;
  pagina(consulta: ConsultaReporte, pagina: Pagina): Promise<FilaReporte[]>;
  totales(consulta: ConsultaReporte): Promise<TotalesReporte>;
}
