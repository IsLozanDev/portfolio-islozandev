import type { DomainEvent } from '@vitrina/plataforma/kernel';
import { recortar } from './recortar.js';
import { TransicionEnvioAsincronoInvalidaError } from './errores.js';

/**
 * Spec 55: ciclo común del resumen diario (RC) y la comunicación de baja (RA), que SUNAT recibe por `sendSummary` y
 * responde con un ticket. Los mismos estados que los CHECK de fe.resumen_diario y fe.comunicacion_baja.
 */
export const ESTADOS_ENVIO_ASINCRONO = ['PENDIENTE', 'ENVIADO', 'ACEPTADO', 'RECHAZADO'] as const;
export type EstadoEnvioAsincrono = (typeof ESTADOS_ENVIO_ASINCRONO)[number];
export const ESTADO_INICIAL_ENVIO_ASINCRONO: EstadoEnvioAsincrono = 'PENDIENTE';
export const VERSION_INICIAL_ENVIO_ASINCRONO = 1;

/** RC: resumen diario; RA: comunicación de baja. */
export const PREFIJOS_ENVIO_ASINCRONO = { resumen: 'RC', baja: 'RA' } as const;
export type PrefijoEnvioAsincrono = (typeof PREFIJOS_ENVIO_ASINCRONO)[keyof typeof PREFIJOS_ENVIO_ASINCRONO];

/**
 * Un proveedor sin `sendSummary` (Nubefact, o sin adaptador): el documento queda RECHAZADO con este código y no se
 * reintenta sin fin. Cabe en codigo_respuesta (varchar 10).
 */
export const CODIGO_PROVEEDOR_SIN_ENVIO_ASINCRONO = 'SIN_RC_RA';

/** Largos de las columnas de 02j. */
const LARGO_MAXIMO_CODIGO_RESPUESTA = 10;
const LARGO_MAXIMO_DESCRIPCION_RESPUESTA = 500;

export interface EnvioAsincronoProps {
  id: string;
  tenantId: string;
  empresaId: string;
  emisorId: string;
  /** `YYYY-MM-DD`: la de los comprobantes informados (ReferenceDate). */
  fechaEmision: string;
  /** `YYYY-MM-DD` en Lima: la del identificador (IssueDate). */
  fechaGeneracion: string;
  correlativo: number;
  identificador: string;
  estado: EstadoEnvioAsincrono;
  ticket: string | null;
  xmlArchivoId: string | null;
  cdrArchivoId: string | null;
  codigoRespuesta: string | null;
  descripcionRespuesta: string | null;
  enviadoEn: Date | null;
  respondidoEn: Date | null;
  creadoEn: Date;
  version: number;
}

/** Lo que el caso de uso resolvió antes de crear el documento: el correlativo sale bajo el bloqueo del emisor. */
export interface DatosNuevoEnvioAsincrono {
  id: string;
  tenantId: string;
  empresaId: string;
  emisorId: string;
  fechaEmision: string;
  fechaGeneracion: string;
  correlativo: number;
}

/** La respuesta final de SUNAT al ticket, o el rechazo directo de `sendSummary`. */
export interface RespuestaEnvioAsincronoFinal {
  aceptado: boolean;
  codigo: string | null;
  descripcion: string | null;
  cdrArchivoId: string | null;
}

/** `RC-20261209-1`: prefijo, fecha de generación sin guiones y correlativo. */
export function identificadorEnvioAsincrono(prefijo: PrefijoEnvioAsincrono, fechaGeneracion: string, correlativo: number): string {
  return `${prefijo}-${fechaGeneracion.replaceAll('-', '')}-${correlativo}`;
}

export function propsIniciales(prefijo: PrefijoEnvioAsincrono, datos: DatosNuevoEnvioAsincrono, ahora: Date): EnvioAsincronoProps {
  return {
    ...datos,
    identificador: identificadorEnvioAsincrono(prefijo, datos.fechaGeneracion, datos.correlativo),
    estado: ESTADO_INICIAL_ENVIO_ASINCRONO,
    ticket: null,
    xmlArchivoId: null,
    cdrArchivoId: null,
    codigoRespuesta: null,
    descripcionRespuesta: null,
    enviadoEn: null,
    respondidoEn: null,
    creadoEn: ahora,
    version: VERSION_INICIAL_ENVIO_ASINCRONO,
  };
}

/**
 * PENDIENTE → ENVIADO con el ticket → ACEPTADO o RECHAZADO según el CDR. Un rechazo directo de `sendSummary` (o un
 * proveedor sin el servicio) pasa de PENDIENTE a RECHAZADO sin ticket. Un error técnico no cambia nada: el barrido
 * reenvía el mismo identificador.
 */
export abstract class EnvioAsincrono {
  protected constructor(protected readonly props: EnvioAsincronoProps) {}

  get datos(): Readonly<EnvioAsincronoProps> {
    return this.props;
  }

  get id(): string {
    return this.props.id;
  }

  registrarEnvio(ticket: string, xmlArchivoId: string | null, ahora: Date): void {
    this.exigirEstado('PENDIENTE');
    this.props.estado = 'ENVIADO';
    this.props.ticket = ticket;
    this.props.xmlArchivoId = xmlArchivoId;
    this.props.enviadoEn = ahora;
    this.cambiado();
  }

  /** Desde ENVIADO (respuesta al ticket) o desde PENDIENTE (rechazo directo, sin ticket). */
  registrarRespuesta(respuesta: RespuestaEnvioAsincronoFinal, ahora: Date): void {
    if (this.props.estado !== 'ENVIADO' && !(this.props.estado === 'PENDIENTE' && !respuesta.aceptado)) {
      throw new TransicionEnvioAsincronoInvalidaError(this.props.identificador, this.props.estado);
    }
    this.props.estado = respuesta.aceptado ? 'ACEPTADO' : 'RECHAZADO';
    this.props.codigoRespuesta = recortar(respuesta.codigo, LARGO_MAXIMO_CODIGO_RESPUESTA);
    this.props.descripcionRespuesta = recortar(respuesta.descripcion, LARGO_MAXIMO_DESCRIPCION_RESPUESTA);
    this.props.cdrArchivoId = respuesta.cdrArchivoId;
    this.props.respondidoEn = ahora;
    this.cambiado();
  }

  /** La comunicación de baja no levanta eventos propios: los levanta su solicitud. */
  extraerEventos(): DomainEvent[] {
    return [];
  }

  private exigirEstado(estado: EstadoEnvioAsincrono): void {
    if (this.props.estado !== estado) throw new TransicionEnvioAsincronoInvalidaError(this.props.identificador, this.props.estado);
  }

  private cambiado(): void {
    this.props.version += 1;
  }
}
