import type { DomainEvent } from '@vitrina/plataforma/kernel';
import {
  AnulacionInvalidaError,
  CdrNoCorrespondeError,
  DatosComprobanteInvalidosError,
  FirmaResumenNoCorrespondeError,
  TransicionComprobanteInvalidaError,
} from '../errores.js';
import {
  comprobanteAceptado,
  comprobanteAnulado,
  comprobanteEmitido,
  comprobanteRechazado,
  notaEmitida,
  type ComprobanteEmitidoEvento,
} from '../eventos-fe.js';
import type { NotaPreparada } from '../nota/preparar-nota.js';
import type { ReferenciaNota } from '../nota/referencia-nota.js';
import type { RegimenIgv } from '../regimen-igv.js';
import type { Adquirente } from './adquirente.js';
import type { Decimal } from './dinero.js';
import { exigirLeyendas, leyendasDeNota, type CodigoLeyenda } from './leyendas.js';
import { calcularLinea, type EntradaLinea, type LineaCalculada } from './linea-comprobante.js';
import { adquirenteDeBoleta } from './reglas-boleta.js';
import { exigirAdquirenteDeFactura, exigirCuotas, type Advertencia, type Cuota } from './reglas-factura.js';
import type { ArchivosRespuesta, RespuestaComprobante, RespuestaFinal } from './respuesta-comprobante.js';
import {
  CODIGO_SUNAT_POR_TIPO,
  ESTADO_INICIAL_COMPROBANTE,
  esEstadoFinal,
  exigirSerieDelTipo,
  formatearNumero,
  type EstadoComprobante,
  type FormaPago,
  type ModoEnvio,
  type Moneda,
  type TipoComprobante,
  type TipoEmision,
} from './tipo-comprobante.js';
import { exigirTipoCambio } from './tipo-cambio.js';
import { calcularTotales, verificarTotalEsperado, type Totales } from './totales.js';

export const VERSION_INICIAL_COMPROBANTE = 1;

/** Spec 55: los estados desde los que un comprobante se da de baja y pasa a ANULADO. */
export const ESTADOS_ANULABLES: readonly EstadoComprobante[] = ['ACEPTADO', 'ACEPTADO_CON_OBSERVACIONES'];
const ESTADO_ANULADO: EstadoComprobante = 'ANULADO';

/** Spec 55: el XML firmado de un comprobante del resumen, anotado al enviar el resumen y antes de su respuesta. */
export interface FirmaResumen {
  hash: string;
  xmlArchivoId: string | null;
}

export interface Origen {
  producto: string;
  id: string;
}

/** Lo que el caso de uso ya resolvió (serie, tasa, umbral, grupos de afectación) antes de pedir el número. */
export interface DatosEmision {
  id: string;
  tenantId: string;
  empresaId: string;
  sucursalId: string;
  emisorId: string;
  tipo: TipoEmision;
  serie: string;
  /** `YYYY-MM-DD` en Lima. */
  fechaEmision: string;
  moneda: Moneda;
  /** Spec 119: el que envió el llamador; se valida contra la moneda al preparar. */
  tipoCambio: Decimal | null;
  formaPago: FormaPago;
  cuotas: Cuota[];
  adquirente: Adquirente | null;
  lineas: EntradaLinea[];
  /** SP-16: cat. 52; exigen una línea exonerada. */
  leyendas: CodigoLeyenda[];
  totalEsperado: Decimal | null;
  modoEnvio: ModoEnvio;
  origen: Origen | null;
  claveIdempotencia: string;
  huellaSolicitud: string;
  advertencias: Advertencia[];
  regimenIgv: RegimenIgv;
  tasaIgv: Decimal;
  umbralBoleta: Decimal;
  creadoPor: string | null;
  creadoEn: Date;
}

export interface ComprobanteProps {
  id: string;
  tenantId: string;
  empresaId: string;
  sucursalId: string;
  emisorId: string;
  tipo: TipoComprobante;
  serie: string;
  numero: number;
  fechaEmision: string;
  moneda: Moneda;
  /** Spec 119: tres decimales, solo en moneda extranjera; null en PEN y en los USD emitidos antes del 119. */
  tipoCambio: Decimal | null;
  formaPago: FormaPago;
  adquirente: Adquirente;
  regimenIgv: RegimenIgv;
  tasaIgv: Decimal;
  totales: Totales;
  modoEnvio: ModoEnvio;
  estado: EstadoComprobante;
  advertencias: Advertencia[];
  origen: Origen | null;
  claveIdempotencia: string;
  huellaSolicitud: string;
  lineas: LineaCalculada[];
  /** SP-16: cat. 52, sin la 1000; las notas las copian del origen. */
  leyendas: CodigoLeyenda[];
  cuotas: Cuota[];
  version: number;
  creadoPor: string | null;
  creadoEn: Date;
  modificadoEn: Date | null;
  /** La respuesta de SUNAT, desde que el envío terminó (spec 52). */
  respuesta: RespuestaComprobante | null;
  /** Solo en una nota (spec 54): el comprobante que modifica, el tipo de nota y el motivo. */
  referencia: ReferenciaNota | null;
  /** Spec 55: solo en un comprobante de modo RESUMEN que espera la respuesta del resumen. */
  firmaResumen?: FirmaResumen | null;
}

/** Validado y calculado, sin número: el número se pide al final de la transacción (TR-CA-095). */
export interface EmisionPreparada {
  datos: DatosEmision;
  adquirente: Adquirente;
  tipoCambio: Decimal | null;
  lineas: LineaCalculada[];
  totales: Totales;
}

function adquirenteSegunTipo(datos: DatosEmision, totales: Totales): Adquirente {
  if (datos.tipo === 'FACTURA') return exigirAdquirenteDeFactura(datos.adquirente);
  return adquirenteDeBoleta(datos.adquirente, totales.total, datos.umbralBoleta);
}

/** TR-RN-017, 018 y 021, las cuotas y el tipo de cambio: todo lo que puede rechazar la emisión, antes de consumir un número. */
export function prepararEmision(datos: DatosEmision): EmisionPreparada {
  if (datos.lineas.length === 0) throw new DatosComprobanteInvalidosError('lineas: el comprobante exige al menos una línea');
  exigirSerieDelTipo(datos.tipo, datos.serie);
  const tipoCambio = exigirTipoCambio(datos.moneda, datos.tipoCambio);
  const lineas = datos.lineas.map((linea, indice) => calcularLinea(linea, indice + 1, datos.tasaIgv));
  exigirLeyendas(datos.leyendas, lineas);
  const totales = calcularTotales(lineas);
  verificarTotalEsperado(totales.total, datos.totalEsperado);
  const adquirente = adquirenteSegunTipo(datos, totales);
  exigirCuotas(datos.formaPago, datos.cuotas, totales.total, datos.fechaEmision);
  return { datos, adquirente, tipoCambio, lineas, totales };
}

/**
 * TR-RF-053 y 054. Inmutable desde que nace (TR-RN-022): solo cambia una vez, de PENDIENTE_ENVIO a un estado
 * final, con la respuesta de SUNAT (TR-RF-059).
 */
export class Comprobante {
  private eventos: DomainEvent[] = [];

  private constructor(private readonly props: ComprobanteProps) {}

  static reconstituir(props: ComprobanteProps): Comprobante {
    return new Comprobante(props);
  }

  /** Nace en PENDIENTE_ENVIO y levanta `cpe.emitido`. */
  static emitir({ datos, adquirente, tipoCambio, lineas, totales }: EmisionPreparada, numero: number): Comprobante {
    const comprobante = new Comprobante({
      id: datos.id,
      tenantId: datos.tenantId,
      empresaId: datos.empresaId,
      sucursalId: datos.sucursalId,
      emisorId: datos.emisorId,
      tipo: datos.tipo,
      serie: datos.serie,
      numero,
      fechaEmision: datos.fechaEmision,
      moneda: datos.moneda,
      tipoCambio,
      formaPago: datos.formaPago,
      adquirente,
      regimenIgv: datos.regimenIgv,
      tasaIgv: datos.tasaIgv,
      totales,
      modoEnvio: datos.modoEnvio,
      estado: ESTADO_INICIAL_COMPROBANTE,
      advertencias: datos.advertencias,
      origen: datos.origen,
      claveIdempotencia: datos.claveIdempotencia,
      huellaSolicitud: datos.huellaSolicitud,
      lineas,
      leyendas: datos.leyendas,
      cuotas: datos.cuotas,
      version: VERSION_INICIAL_COMPROBANTE,
      creadoPor: datos.creadoPor,
      creadoEn: datos.creadoEn,
      modificadoEn: null,
      respuesta: null,
      referencia: null,
    });
    comprobante.eventos.push(comprobante.eventoEmitido());
    return comprobante;
  }

  /**
   * TR-RF-055 y 056: la nota copia del origen la empresa, la sucursal, el adquirente, la moneda, el IGV y el modo de
   * envío. Nace en PENDIENTE_ENVIO y levanta `cpe.emitido` (el 52 la envía sin cambios) y `cpe.nota_emitida`.
   */
  static emitirNota({ datos, origen, referencia, tipoCambio, lineas, totales }: NotaPreparada, numero: number): Comprobante {
    const nota = new Comprobante({
      id: datos.id,
      tenantId: datos.tenantId,
      empresaId: origen.empresaId,
      sucursalId: origen.sucursalId,
      emisorId: datos.emisorId,
      tipo: datos.tipo,
      serie: datos.serie,
      numero,
      fechaEmision: datos.fechaEmision,
      moneda: origen.moneda,
      tipoCambio,
      formaPago: origen.formaPago,
      adquirente: { ...origen.adquirente },
      regimenIgv: origen.regimenIgv,
      tasaIgv: origen.tasaIgv,
      totales,
      modoEnvio: origen.modoEnvio,
      estado: ESTADO_INICIAL_COMPROBANTE,
      advertencias: [],
      origen: datos.origen,
      claveIdempotencia: datos.claveIdempotencia,
      huellaSolicitud: datos.huellaSolicitud,
      lineas,
      leyendas: leyendasDeNota(origen.leyendas, lineas),
      cuotas: [],
      version: VERSION_INICIAL_COMPROBANTE,
      creadoPor: datos.creadoPor,
      creadoEn: datos.creadoEn,
      modificadoEn: null,
      respuesta: null,
      referencia,
    });
    nota.eventos.push(nota.eventoEmitido(), nota.eventoNotaEmitida(referencia));
    return nota;
  }

  get datos(): Readonly<ComprobanteProps> {
    return this.props;
  }

  get id(): string {
    return this.props.id;
  }

  get numeroFormateado(): string {
    return formatearNumero(this.props.serie, this.props.numero);
  }

  /**
   * TR-RF-059: la respuesta final de SUNAT, una sola vez y solo desde PENDIENTE_ENVIO. Sube la versión y levanta
   * `cpe.aceptado` (también con observaciones) o `cpe.rechazado`.
   */
  registrarRespuesta(respuesta: RespuestaFinal, archivos: ArchivosRespuesta, ahora: Date): void {
    if (this.props.estado !== ESTADO_INICIAL_COMPROBANTE) throw new TransicionComprobanteInvalidaError(this.props.estado);
    const registrada: RespuestaComprobante = { ...respuesta, ...archivos, respondidoEn: ahora };
    this.props.estado = respuesta.resultado;
    this.props.respuesta = registrada;
    this.props.version += 1;
    this.props.modificadoEn = ahora;
    this.eventos.push(this.eventoRespuesta(registrada));
  }

  /**
   * Spec 56b: el CDR que faltó porque ARC falló tras la respuesta. Solo en estado final y sin CDR; la única
   * excepción a TR-RN-022 (el trigger de 02h la permite). Sube la versión y no levanta eventos: nada tributario cambia.
   */
  adjuntarCdrRecuperado(cdrArchivoId: string, ahora: Date): void {
    const { estado, respuesta } = this.props;
    if (!esEstadoFinal(estado) || !respuesta || respuesta.cdrArchivoId !== null) throw new CdrNoCorrespondeError(estado);
    this.props.respuesta = { ...respuesta, cdrArchivoId };
    this.props.version += 1;
    this.props.modificadoEn = ahora;
  }

  /**
   * Spec 55: el resumen firmó el XML del comprobante y lo guardó en ARC. Solo en modo RESUMEN y PENDIENTE_ENVIO (el
   * trigger deja cambiar hash y xml_archivo_id antes del estado final); una sola vez.
   */
  anotarFirmaResumen(firma: FirmaResumen, ahora: Date): void {
    const { estado, modoEnvio, firmaResumen } = this.props;
    if (estado !== ESTADO_INICIAL_COMPROBANTE || modoEnvio !== 'RESUMEN' || firmaResumen) throw new FirmaResumenNoCorrespondeError(estado);
    this.props.firmaResumen = { ...firma };
    this.props.version += 1;
    this.props.modificadoEn = ahora;
  }

  /**
   * Spec 55 (TR-RF-058): SUNAT aceptó la baja. Solo desde un estado aceptado; cambia solo el estado, la versión y la
   * modificación (el trigger de 02j no deja más) y levanta `cpe.anulado`.
   */
  anular(ahora: Date): void {
    if (!ESTADOS_ANULABLES.includes(this.props.estado)) throw new AnulacionInvalidaError(this.props.estado);
    this.props.estado = ESTADO_ANULADO;
    this.props.version += 1;
    this.props.modificadoEn = ahora;
    this.eventos.push(comprobanteAnulado(this.props.version, this.cargaComun(), ahora));
  }

  /** ¿La solicitud repetida trae el mismo contenido que la original? */
  tieneLaHuella(huella: string): boolean {
    return this.props.huellaSolicitud === huella;
  }

  extraerEventos(): DomainEvent[] {
    const pendientes = this.eventos;
    this.eventos = [];
    return pendientes;
  }

  private eventoEmitido(): DomainEvent {
    return comprobanteEmitido(this.props.version, this.cargaComun(), this.props.creadoEn);
  }

  /** Sin datos del adquirente (TR-RNF-026). */
  private eventoNotaEmitida(referencia: ReferenciaNota): DomainEvent {
    const { id, tipo, serie, numero, totales, moneda, origen, version, creadoEn } = this.props;
    const carga = {
      comprobante_id: id,
      tipo: CODIGO_SUNAT_POR_TIPO[tipo],
      serie,
      numero,
      total: totales.total.aTexto(),
      moneda,
      tipo_nota: referencia.tipoNota,
      comprobante_origen_id: referencia.comprobanteOrigenId,
      serie_origen: referencia.serieOrigen,
      numero_origen: referencia.numeroOrigen,
      origen_producto: origen?.producto ?? null,
      origen_id: origen?.id ?? null,
    };
    return notaEmitida(version, carga, creadoEn);
  }

  private eventoRespuesta(respuesta: RespuestaComprobante): DomainEvent {
    const { version } = this.props;
    if (respuesta.resultado === 'RECHAZADO') {
      const carga = {
        ...this.cargaComun(),
        codigo_respuesta: respuesta.codigo,
        descripcion_respuesta: respuesta.descripcion,
        xml_archivo_id: respuesta.xmlArchivoId,
      };
      return comprobanteRechazado(version, carga, respuesta.respondidoEn);
    }
    const carga = {
      ...this.cargaComun(),
      codigo_respuesta: respuesta.codigo,
      observaciones: respuesta.observaciones,
      xml_archivo_id: respuesta.xmlArchivoId,
      cdr_archivo_id: respuesta.cdrArchivoId,
    };
    return comprobanteAceptado(version, carga, respuesta.respondidoEn);
  }

  /** Sin datos del adquirente (TR-RNF-026). */
  private cargaComun(): ComprobanteEmitidoEvento {
    const { id, tipo, serie, numero, totales, moneda, estado, origen } = this.props;
    return {
      comprobante_id: id,
      tipo: CODIGO_SUNAT_POR_TIPO[tipo],
      serie,
      numero,
      total: totales.total.aTexto(),
      moneda,
      estado,
      origen_producto: origen?.producto ?? null,
      origen_id: origen?.id ?? null,
    };
  }
}
