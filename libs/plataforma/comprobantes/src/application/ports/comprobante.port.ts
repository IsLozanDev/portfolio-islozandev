import type { EstadoSolicitudBaja, ViaBaja } from '../../domain/baja/solicitud-baja.js';
import type { CodigoLeyenda } from '../../domain/comprobante/leyendas.js';
import type { EstadoComprobante, FormaPago, ModoEnvio, Moneda, TipoEmision } from '../../domain/comprobante/tipo-comprobante.js';

export const COMPROBANTE_PORT = Symbol('ComprobantePort');

export interface CuotaComando {
  monto: string;
  /** `YYYY-MM-DD`. */
  fechaVencimiento: string;
}

export interface AdquirenteComando {
  /** Código interno de TIPO_DOC_IDENTIDAD: `RUC`, `DNI`, `DOC_0`… */
  tipoDocumento: string;
  numero: string;
  nombre: string;
  correo?: string;
  personaId?: string;
}

export interface LineaComando {
  codigo?: string;
  descripcion: string;
  /** Código de UNIDAD_MEDIDA (cat. 03): `NIU`, `ZZ`… */
  unidad: string;
  cantidad: string;
  /** Sin IGV. La línea lleva este o `precioUnitario`, nunca los dos. */
  valorUnitario?: string;
  /** SP-17: con IGV. El total de la línea es exactamente cantidad × precio. */
  precioUnitario?: string;
  /** Código de AFECTACION_IGV (cat. 07): 10 gravado, 20 exonerado, 30 inafecto. */
  afectacionIgv: string;
}

export interface EmitirComprobanteComando {
  tipo: TipoEmision;
  empresaId: string;
  sucursalId: string;
  /** Sin serie, FE toma la única activa del tipo en la sucursal. */
  serie?: string;
  moneda: Moneda;
  /** Spec 119: obligatorio en USD (mayor que 0, hasta 3 decimales) y no se acepta en PEN. */
  tipoCambio?: string;
  formaPago: FormaPago;
  cuotas?: CuotaComando[];
  /** Sin adquirente, la boleta va a «Clientes varios» (hasta el umbral). */
  adquirente?: AdquirenteComando;
  lineas: LineaComando[];
  /** SP-16: cat. 52, `2001` bienes y `2002` servicios en la Amazonía. Exigen una línea exonerada. */
  leyendas?: CodigoLeyenda[];
  /** Si difiere del calculado en más de S/ 0,01, 422. */
  totalEsperado?: string;
  modoEnvio?: ModoEnvio;
  origen?: { producto: string; id: string };
  /** uuid. La misma clave con el mismo contenido devuelve el comprobante existente. */
  claveIdempotencia: string;
}

/** Nota de crédito o de débito sobre una factura o boleta aceptada (spec 54). */
export interface EmitirNotaComando {
  comprobanteOrigenId: string;
  /** Código del cat. 09 (crédito) o 10 (débito). */
  tipoNota: string;
  /** De 5 a 250 caracteres. */
  motivo: string;
  /** Sin serie, FE toma la única serie activa de la nota en la sucursal del origen con la letra del origen. */
  serie?: string;
  /** Obligatorias salvo en las NC 01, 02 y 06, que copian las del origen. */
  lineas?: LineaComando[];
  /** Si se envía, debe ser la del origen; si no, la nota toma la del origen. */
  moneda?: Moneda;
  /** Spec 119: sin él, la nota toma el del origen. En una nota en PEN no se acepta. */
  tipoCambio?: string;
  origen?: { producto: string; id: string };
  /** uuid. La misma clave con el mismo contenido devuelve la nota existente. */
  claveIdempotencia: string;
}

export interface TotalesEmitidos {
  gravado: string;
  exonerado: string;
  inafecto: string;
  igv: string;
  total: string;
}

export interface AdvertenciaEmitida {
  codigo: string;
  mensaje: string;
}

export interface ComprobanteEmitido {
  comprobanteId: string;
  serie: string;
  numero: number;
  numeroFormateado: string;
  /** PENDIENTE_ENVIO al emitir; una repetición devuelve el estado actual (el 52 lo avanza). */
  estado: EstadoComprobante;
  totales: TotalesEmitidos;
  advertencias: AdvertenciaEmitida[];
  repetido: boolean;
}

/**
 * TR-RF-053 y 054. El tenant sale del TenantContext; se une a la transacción del llamador (o abre una) y numera
 * con SEQ al final de ella: si el llamador revierte, el número no se consume. Montos como texto decimal.
 */
export interface ComprobantePort {
  emitir(comando: EmitirComprobanteComando): Promise<ComprobanteEmitido>;
  /** TR-RF-055: valida el saldo con la fila del origen bloqueada y numera en la serie de NC de la sucursal del origen. */
  emitirNotaCredito(comando: EmitirNotaComando): Promise<ComprobanteEmitido>;
  /** TR-RF-056. */
  emitirNotaDebito(comando: EmitirNotaComando): Promise<ComprobanteEmitido>;
  /** TR-RF-058 (spec 55, CC-09): la misma validación que `POST /v1/fe/comprobantes/{id}/baja`. */
  solicitarBaja(comando: SolicitarBajaComando): Promise<BajaSolicitada>;
}

/** Spec 55: la baja de un comprobante aceptado, con motivo de 5 a 100 caracteres. */
export interface SolicitarBajaComando {
  comprobanteId: string;
  motivo: string;
}

export interface BajaSolicitada {
  solicitudId: string;
  comprobanteId: string;
  /** BAJA: comunicación RA (serie F); RESUMEN: ítem ANULAR del siguiente resumen (serie B). */
  via: ViaBaja;
  estado: EstadoSolicitudBaja;
  motivo: string;
  comunicacionBajaId: string | null;
  solicitadaEn: Date;
}
