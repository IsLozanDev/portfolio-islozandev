import { AggregateRoot } from '@vitrina/plataforma/kernel';
import { EVENTOS_AUD, type ArcoPorVencer, type ArcoSolicitado } from '../eventos.js';
import {
  ESTADOS_ARCO_ABIERTOS,
  LONGITUD_MAXIMA_CORREO_TITULAR,
  LONGITUD_MAXIMA_DESCRIPCION_ARCO,
  LONGITUD_MAXIMA_DOCUMENTO_TITULAR,
  LONGITUD_MAXIMA_NOMBRE_TITULAR,
  LONGITUD_MINIMA_DESCRIPCION_ARCO,
  UMBRALES_ALERTA_ARCO,
  type CanalArco,
  type DerechoArco,
  type EstadoArco,
  type TipoDocumentoTitular,
  type UmbralAlertaArco,
} from './derechos-arco.js';
import { CorreoTitularRequeridoError, DatoArcoInvalidoError, DocumentoIdentidadInvalidoError, RecepcionFuturaError } from './errores-arco.js';
import { fechaEnPeru } from './numero-arco.js';
import { diasRestantesEnAlerta, fechaDeAlerta, type PlazoArco } from './plazo-arco.js';

export const AGREGADO_SOLICITUD_ARCO = 'solicitud_arco';
const VERSION_ESQUEMA = 1;
const LONGITUD_MINIMA_TEXTO = 1;

export interface TitularArco {
  tipoDocumento: TipoDocumentoTitular;
  numeroDocumento: string;
  nombre: string;
  /** Obligatorio en canal CORREO. */
  correo: string | null;
}

export interface AlertaArcoEmitida {
  umbral: UmbralAlertaArco;
  emitidaEn: Date;
}

/** Lo que el responsable de datos ingresa. El id lo genera el cliente para subir antes el documento. */
export interface PedidoArco {
  id: string;
  derecho: DerechoArco;
  descripcion: string;
  canal: CanalArco;
  /** `YYYY-MM-DD` en hora de Perú. */
  recibidaEn: string;
  titular: TitularArco;
  documentoArchivoId: string | null;
}

/** El pedido ya validado: textos sin espacios alrededor y con documento. */
export interface PedidoArcoValido extends PedidoArco {
  documentoArchivoId: string;
}

export interface SolicitudArcoProps {
  tenantId: string;
  numero: string;
  derecho: DerechoArco;
  descripcion: string;
  canal: CanalArco;
  recibidaEn: string;
  titular: TitularArco;
  personaTitularId: string | null;
  documentoArchivoId: string;
  estado: EstadoArco;
  plazo: PlazoArco;
  registradaPor: string | null;
  creadoEn: Date;
  modificadoEn: Date | null;
  alertas: AlertaArcoEmitida[];
}

export interface DatosRegistroArco {
  pedido: PedidoArco;
  tenantId: string;
  numero: string;
  /** La persona de PER con ese documento, si existe en el tenant. */
  personaTitularId: string | null;
  /** Usuario del token; null si no hay actor. */
  registradaPor: string | null;
}

/**
 * Solicitud de derechos ARCO (TR-RF-088) que registra el responsable de datos del tenant. El plazo en días hábiles se
 * copia al registrar: un cambio posterior del parámetro no la mueve.
 */
export class SolicitudArco extends AggregateRoot {
  private constructor(
    id: string,
    version: number,
    private readonly props: SolicitudArcoProps,
  ) {
    super(id, version);
  }

  /** Lo que el pedido debe cumplir antes de leer el documento, el plazo y el número. Devuelve el pedido limpio. */
  static validar(pedido: PedidoArco, ahora: Date): PedidoArcoValido {
    if (pedido.recibidaEn > fechaEnPeru(ahora)) throw new RecepcionFuturaError();
    if (!pedido.documentoArchivoId) throw new DocumentoIdentidadInvalidoError('FALTANTE');
    return {
      ...pedido,
      documentoArchivoId: pedido.documentoArchivoId,
      descripcion: textoValido('descripcion', pedido.descripcion, LONGITUD_MINIMA_DESCRIPCION_ARCO, LONGITUD_MAXIMA_DESCRIPCION_ARCO),
      titular: titularValido(pedido.titular, pedido.canal),
    };
  }

  /** Nace REGISTRADA y publica `arco.solicitado` en la transacción del registro (regla 4). */
  static registrar(datos: DatosRegistroArco, plazo: PlazoArco, ahora: Date): SolicitudArco {
    const pedido = SolicitudArco.validar(datos.pedido, ahora);
    const solicitud = new SolicitudArco(pedido.id, 0, {
      tenantId: datos.tenantId,
      numero: datos.numero,
      derecho: pedido.derecho,
      descripcion: pedido.descripcion,
      canal: pedido.canal,
      recibidaEn: pedido.recibidaEn,
      titular: pedido.titular,
      personaTitularId: datos.personaTitularId,
      documentoArchivoId: pedido.documentoArchivoId,
      estado: 'REGISTRADA',
      plazo,
      registradaPor: datos.registradaPor,
      creadoEn: ahora,
      modificadoEn: null,
      alertas: [],
    });
    solicitud.publicarSolicitada();
    return solicitud;
  }

  static reconstituir(id: string, version: number, props: SolicitudArcoProps): SolicitudArco {
    return new SolicitudArco(id, version, { ...props, titular: { ...props.titular }, plazo: { ...props.plazo }, alertas: [...props.alertas] });
  }

  /** El mismo id con el mismo pedido ya validado: el reintento devuelve la solicitud existente (idempotencia). */
  coincideCon(pedido: PedidoArcoValido): boolean {
    const { titular } = this.props;
    return (
      this.props.derecho === pedido.derecho &&
      this.props.descripcion === pedido.descripcion &&
      this.props.canal === pedido.canal &&
      this.props.recibidaEn === pedido.recibidaEn &&
      this.props.documentoArchivoId === pedido.documentoArchivoId &&
      titular.tipoDocumento === pedido.titular.tipoDocumento &&
      titular.numeroDocumento === pedido.titular.numeroDocumento &&
      titular.nombre === pedido.titular.nombre &&
      titular.correo === pedido.titular.correo
    );
  }

  get estaAbierta(): boolean {
    return ESTADOS_ARCO_ABIERTOS.includes(this.props.estado);
  }

  /** Abierta y con el último día del plazo ya pasado. */
  vencidaAl(hoy: string): boolean {
    return this.estaAbierta && this.props.plazo.venceEn < hoy;
  }

  /** Umbrales cuya fecha llegó y cuya alerta no salió. Solo una solicitud abierta tiene plazo corriendo. */
  umbralesPendientes(hoy: string): UmbralAlertaArco[] {
    if (!this.estaAbierta) return [];
    const emitidos = new Set(this.props.alertas.map((alerta) => alerta.umbral));
    return UMBRALES_ALERTA_ARCO.filter((umbral) => fechaDeAlerta(this.props.plazo, umbral) <= hoy && !emitidos.has(umbral));
  }

  /** Deja la alerta del umbral y publica `aud.arco.por_vencer`. Devuelve false si ya no corresponde. */
  emitirAlerta(umbral: UmbralAlertaArco, ahora: Date): boolean {
    if (!this.umbralesPendientes(fechaEnPeru(ahora)).includes(umbral)) return false;
    this.props.alertas.push({ umbral, emitidaEn: ahora });
    const payload: ArcoPorVencer = {
      solicitud_id: this.id,
      numero: this.props.numero,
      umbral,
      dias_restantes: diasRestantesEnAlerta(this.props.plazo.diasHabiles, umbral),
      vence_en: this.props.plazo.venceEn,
    };
    this.raise({ eventType: EVENTOS_AUD.arcoPorVencer, aggregateType: AGREGADO_SOLICITUD_ARCO, schemaVersion: VERSION_ESQUEMA, payload });
    return true;
  }

  get datos(): Readonly<SolicitudArcoProps> {
    return this.props;
  }

  private publicarSolicitada(): void {
    const payload: ArcoSolicitado = { solicitud_id: this.id, numero: this.props.numero, derecho: this.props.derecho, vence_en: this.props.plazo.venceEn };
    this.raise({ eventType: EVENTOS_AUD.arcoSolicitado, aggregateType: AGREGADO_SOLICITUD_ARCO, schemaVersion: VERSION_ESQUEMA, payload });
  }
}

function titularValido(titular: TitularArco, canal: CanalArco): TitularArco {
  const correo = titular.correo?.trim() || null;
  if (canal === 'CORREO' && !correo) throw new CorreoTitularRequeridoError();
  return {
    tipoDocumento: titular.tipoDocumento,
    numeroDocumento: textoValido('titular.numero_documento', titular.numeroDocumento, LONGITUD_MINIMA_TEXTO, LONGITUD_MAXIMA_DOCUMENTO_TITULAR),
    nombre: textoValido('titular.nombre', titular.nombre, LONGITUD_MINIMA_TEXTO, LONGITUD_MAXIMA_NOMBRE_TITULAR),
    correo: correo === null ? null : textoValido('titular.correo', correo, LONGITUD_MINIMA_TEXTO, LONGITUD_MAXIMA_CORREO_TITULAR),
  };
}

function textoValido(campo: string, valor: string, minimo: number, maximo: number): string {
  const limpio = valor.trim();
  if (limpio.length < minimo) throw new DatoArcoInvalidoError(campo, `exige al menos ${minimo} caracteres`);
  if (limpio.length > maximo) throw new DatoArcoInvalidoError(campo, `admite hasta ${maximo} caracteres`);
  return limpio;
}
