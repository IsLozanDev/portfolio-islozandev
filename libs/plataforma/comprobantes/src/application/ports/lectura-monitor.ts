import type { CodigoTipoComprobante, EstadoComprobante, Moneda } from '../../domain/comprobante/tipo-comprobante.js';
import type { FiltroMonitor, PaginacionMonitor } from '../../domain/monitor/filtro-monitor.js';
import type { LineaVista } from '../vista-comprobante.js';

/** Lo que el actor puede leer: sin alcance TENANT, solo la sucursal de X-Sucursal-Id (patrón del 20b). */
export interface AlcanceMonitor {
  sucursalForzada?: string;
}

/** El filtro validado con el alcance del actor. */
export interface FiltroMonitorResuelto extends FiltroMonitor, AlcanceMonitor {}

export interface AdquirenteMonitor {
  tipoDocumento: string;
  numero: string;
  nombre: string;
}

/** Una fila de la lista y de la exportación. Montos como texto decimal. */
export interface ComprobanteMonitor {
  id: string;
  tipo: CodigoTipoComprobante;
  serie: string;
  numero: number;
  /** `YYYY-MM-DD`. */
  fechaEmision: string;
  sucursalId: string;
  adquirente: AdquirenteMonitor;
  total: string;
  moneda: Moneda;
  estado: EstadoComprobante;
  modoEnvio: string;
  codigoRespuesta: string | null;
  descripcionRespuesta: string | null;
  /** Filas de fe.envio del comprobante. */
  intentos: number;
  /** De fe.reintento_envio; false si el comprobante nunca entró al calendario. */
  vencido: boolean;
}

/** Un intento de fe.envio. */
export interface IntentoMonitor {
  intento: number;
  resultado: string;
  codigo: string | null;
  descripcion: string | null;
  enviadoEn: Date;
  duracionMs: number | null;
}

export interface ComprobanteMonitorDetalle extends ComprobanteMonitor {
  observaciones: string[];
  respondidoEn: Date | null;
  xmlArchivoId: string | null;
  cdrArchivoId: string | null;
  /** Del más antiguo al más reciente. */
  intentosEnvio: IntentoMonitor[];
  /** Solo mientras el calendario de reintentos (spec 56) está PENDIENTE. */
  proximoIntentoEn: Date | null;
  venceEnvioEn: Date | null;
  /** Spec 58b: por `orden`, para armar la nota de crédito. */
  lineas: LineaVista[];
  /** IGV + IPM aplicada (`'0.1800'`). */
  tasaIgv: string;
}

export interface CantidadPorEstado {
  estado: EstadoComprobante;
  cantidad: number;
}

/** fe.comprobante del tenant del contexto, dentro de UnitOfWork.run. */
export interface LecturaMonitor {
  /** Por fecha de emisión descendente. */
  listar(filtro: FiltroMonitorResuelto, paginacion: PaginacionMonitor): Promise<{ items: ComprobanteMonitor[]; total: number }>;
  /** Solo los estados con comprobantes; ignora `estado`. */
  contarPorEstado(filtro: FiltroMonitorResuelto): Promise<CantidadPorEstado[]>;
  /** null si no existe en el tenant o queda fuera del alcance. */
  detalle(comprobanteId: string, alcance: AlcanceMonitor): Promise<ComprobanteMonitorDetalle | null>;
  contar(filtro: FiltroMonitorResuelto): Promise<number>;
  /** Todas las filas del filtro en lotes, por keyset: memoria acotada sin offset. */
  recorrer(filtro: FiltroMonitorResuelto, alLote: (comprobantes: ComprobanteMonitor[]) => Promise<void>): Promise<void>;
}
