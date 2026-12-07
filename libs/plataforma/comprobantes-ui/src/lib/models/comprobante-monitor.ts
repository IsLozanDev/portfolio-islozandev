import { ESTADOS_COMPROBANTE, type EstadoComprobante, type ModoEnvio, type Moneda, type ResultadoEnvio, type TipoComprobante } from './estado-comprobante';

/** DTO de `/v1/fe/monitor/comprobantes` (spec 57). */
export interface ComprobanteMonitorRespuesta {
  id: string;
  tipo: TipoComprobante;
  numero: string;
  fecha_emision: string;
  sucursal_id: string;
  adquirente: { tipo_documento: string; numero: string; nombre: string };
  total: string;
  moneda: Moneda;
  estado: EstadoComprobante;
  modo_envio: ModoEnvio;
  codigo_respuesta: string | null;
  descripcion_respuesta: string | null;
  intentos: number;
  vencido: boolean;
}

export interface ListadoMonitorRespuesta {
  items: ComprobanteMonitorRespuesta[];
  total: number;
}

export interface IntentoEnvioRespuesta {
  intento: number;
  resultado: ResultadoEnvio;
  codigo: string | null;
  descripcion: string | null;
  enviado_en: string;
  duracion_ms: number | null;
}

export interface DetalleMonitorRespuesta extends ComprobanteMonitorRespuesta {
  observaciones: string[];
  respondido_en: string | null;
  tiene_xml: boolean;
  tiene_cdr: boolean;
  intentos_envio: IntentoEnvioRespuesta[];
  proximo_intento_en: string | null;
  vence_envio_en: string | null;
}

/** Solo los estados con comprobantes pueden faltar: valen 0. */
export type TotalesPorEstadoRespuesta = Partial<Record<EstadoComprobante, number>>;

export interface UrlFirmadaRespuesta {
  url: string;
  expira_en: string;
}

export interface AdquirenteMonitor {
  tipoDocumento: string;
  numero: string;
  nombre: string;
}

export interface FilaMonitor {
  id: string;
  tipo: TipoComprobante;
  /** Serie-número, `F001-00000123`. */
  numero: string;
  /** `YYYY-MM-DD`. */
  fechaEmision: string;
  sucursalId: string;
  adquirente: AdquirenteMonitor;
  /** Decimal como texto, `236.00`. */
  total: string;
  moneda: Moneda;
  estado: EstadoComprobante;
  modoEnvio: ModoEnvio;
  codigoRespuesta: string | null;
  descripcionRespuesta: string | null;
  intentos: number;
  vencido: boolean;
}

export interface ListadoMonitor {
  items: FilaMonitor[];
  total: number;
}

export interface IntentoEnvio {
  intento: number;
  resultado: ResultadoEnvio;
  codigo: string | null;
  descripcion: string | null;
  /** Instante ISO. */
  enviadoEn: string;
  duracionMs: number | null;
}

export interface DetalleMonitor extends FilaMonitor {
  observaciones: string[];
  respondidoEn: string | null;
  tieneXml: boolean;
  tieneCdr: boolean;
  /** Del más antiguo al más reciente. */
  intentosEnvio: IntentoEnvio[];
  proximoIntentoEn: string | null;
  venceEnvioEn: string | null;
}

export type TotalesPorEstado = Readonly<Record<EstadoComprobante, number>>;

export interface UrlFirmada {
  url: string;
  expiraEn: string;
}

export function aFilaMonitor(respuesta: ComprobanteMonitorRespuesta): FilaMonitor {
  return {
    id: respuesta.id,
    tipo: respuesta.tipo,
    numero: respuesta.numero,
    fechaEmision: respuesta.fecha_emision,
    sucursalId: respuesta.sucursal_id,
    adquirente: { tipoDocumento: respuesta.adquirente.tipo_documento, numero: respuesta.adquirente.numero, nombre: respuesta.adquirente.nombre },
    total: respuesta.total,
    moneda: respuesta.moneda,
    estado: respuesta.estado,
    modoEnvio: respuesta.modo_envio,
    codigoRespuesta: respuesta.codigo_respuesta,
    descripcionRespuesta: respuesta.descripcion_respuesta,
    intentos: respuesta.intentos,
    vencido: respuesta.vencido,
  };
}

export function aListadoMonitor({ items, total }: ListadoMonitorRespuesta): ListadoMonitor {
  return { items: items.map(aFilaMonitor), total };
}

function aIntentoEnvio(respuesta: IntentoEnvioRespuesta): IntentoEnvio {
  return {
    intento: respuesta.intento,
    resultado: respuesta.resultado,
    codigo: respuesta.codigo,
    descripcion: respuesta.descripcion,
    enviadoEn: respuesta.enviado_en,
    duracionMs: respuesta.duracion_ms,
  };
}

export function aDetalleMonitor(respuesta: DetalleMonitorRespuesta): DetalleMonitor {
  return {
    ...aFilaMonitor(respuesta),
    observaciones: respuesta.observaciones,
    respondidoEn: respuesta.respondido_en,
    tieneXml: respuesta.tiene_xml,
    tieneCdr: respuesta.tiene_cdr,
    intentosEnvio: respuesta.intentos_envio.map(aIntentoEnvio),
    proximoIntentoEn: respuesta.proximo_intento_en,
    venceEnvioEn: respuesta.vence_envio_en,
  };
}

export function aTotalesPorEstado(respuesta: TotalesPorEstadoRespuesta): TotalesPorEstado {
  return Object.fromEntries(ESTADOS_COMPROBANTE.map((estado) => [estado, respuesta[estado] ?? 0])) as Record<EstadoComprobante, number>;
}

export function aUrlFirmada(respuesta: UrlFirmadaRespuesta): UrlFirmada {
  return { url: respuesta.url, expiraEn: respuesta.expira_en };
}
