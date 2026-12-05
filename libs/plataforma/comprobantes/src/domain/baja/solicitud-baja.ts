import type { DomainEvent } from '@vitrina/plataforma/kernel';
import { diasEntre, type FechaCalendario } from '@vitrina/plataforma/org';
import type { Comprobante } from '../comprobante/comprobante.js';
import { CODIGO_SUNAT_POR_TIPO, type EstadoComprobante } from '../comprobante/tipo-comprobante.js';
import {
  ComprobanteConNotasError,
  ComprobanteNoAceptadoParaBajaError,
  MotivoBajaInvalidoError,
  PlazoBajaVencidoError,
  TransicionSolicitudBajaInvalidaError,
} from '../errores.js';
import { bajaRechazada, bajaSolicitada } from '../eventos-fe.js';

/** Los mismos que los CHECK de fe.solicitud_baja. */
export const VIAS_BAJA = ['BAJA', 'RESUMEN'] as const;
export type ViaBaja = (typeof VIAS_BAJA)[number];
export const ESTADOS_SOLICITUD_BAJA = ['SOLICITADA', 'ENVIADA', 'ACEPTADA', 'RECHAZADA'] as const;
export type EstadoSolicitudBaja = (typeof ESTADOS_SOLICITUD_BAJA)[number];
const ESTADOS_FINALES_SOLICITUD: readonly EstadoSolicitudBaja[] = ['ACEPTADA', 'RECHAZADA'];

export const LARGO_MINIMO_MOTIVO_BAJA = 5;
/** `VoidReasonDescription` de VoidedDocuments admite 100 caracteres. */
export const LARGO_MAXIMO_MOTIVO_BAJA = 100;
/** `plat.fe.plazo_baja_dias` por defecto; el SRS pide verificar el plazo vigente de SUNAT antes de producción. */
export const PLAZO_BAJA_DIAS_POR_DEFECTO = 7;
const VERSION_INICIAL_SOLICITUD = 1;
const ESTADOS_ACEPTADOS: readonly EstadoComprobante[] = ['ACEPTADO', 'ACEPTADO_CON_OBSERVACIONES'];
const LETRA_SERIE_FACTURA = 'F';

export interface SolicitudBajaProps {
  id: string;
  tenantId: string;
  comprobanteId: string;
  motivo: string;
  via: ViaBaja;
  estado: EstadoSolicitudBaja;
  comunicacionBajaId: string | null;
  resumenId: string | null;
  solicitadoPor: string | null;
  solicitadoEn: Date;
  version: number;
}

/** Lo que la baja comprueba del comprobante y de su entorno antes de crear la solicitud. */
export interface EntradaSolicitudBaja {
  id: string;
  comprobante: Comprobante;
  motivo: string;
  plazoDias: number;
  hoy: FechaCalendario;
  tieneNotasVivas: boolean;
  /** Solo en la vía BAJA: la comunicación RA que se crea con la solicitud. */
  comunicacionBajaId: string | null;
  solicitadoPor: string | null;
  ahora: Date;
}

/** Datos del rechazo de SUNAT para el aviso: sin datos del adquirente. */
export interface RechazoBaja {
  comprobante: Comprobante;
  identificador: string;
  codigo: string | null;
  descripcion: string | null;
}

/** Factura y sus notas (serie F) por comunicación de baja; boleta y sus notas (serie B) por el resumen diario. */
export function viaDeBaja(serie: string): ViaBaja {
  return serie.startsWith(LETRA_SERIE_FACTURA) ? 'BAJA' : 'RESUMEN';
}

/** TR-CA-149: fuera del plazo, 422 que sugiere la nota de crédito tipo 01. */
export function exigirDentroDelPlazo(fechaEmision: FechaCalendario, plazoDias: number, hoy: FechaCalendario): void {
  if (diasEntre(fechaEmision, hoy) > plazoDias) throw new PlazoBajaVencidoError();
}

function exigirMotivo(motivo: string): string {
  const limpio = motivo.trim();
  if (limpio.length < LARGO_MINIMO_MOTIVO_BAJA || limpio.length > LARGO_MAXIMO_MOTIVO_BAJA) {
    throw new MotivoBajaInvalidoError(LARGO_MINIMO_MOTIVO_BAJA, LARGO_MAXIMO_MOTIVO_BAJA);
  }
  return limpio;
}

/**
 * TR-RF-058: la baja de un comprobante aceptado. Una sola viva por comprobante (ux_solicitud_baja_viva); una
 * RECHAZADA libera el comprobante para otra.
 */
export class SolicitudBaja {
  private eventos: DomainEvent[] = [];

  private constructor(private readonly props: SolicitudBajaProps) {}

  static reconstituir(props: SolicitudBajaProps): SolicitudBaja {
    return new SolicitudBaja({ ...props });
  }

  /** Aceptado, dentro del plazo, sin notas vivas y con motivo de 5 a 100 caracteres. Levanta `fe.baja.solicitada`. */
  static solicitar(entrada: EntradaSolicitudBaja): SolicitudBaja {
    const { comprobante, plazoDias, hoy, tieneNotasVivas } = entrada;
    const { estado, fechaEmision, serie } = comprobante.datos;
    if (!ESTADOS_ACEPTADOS.includes(estado)) throw new ComprobanteNoAceptadoParaBajaError(estado);
    exigirDentroDelPlazo(fechaEmision, plazoDias, hoy);
    if (tieneNotasVivas) throw new ComprobanteConNotasError();
    const via = viaDeBaja(serie);
    const solicitud = new SolicitudBaja({
      id: entrada.id,
      tenantId: comprobante.datos.tenantId,
      comprobanteId: comprobante.id,
      motivo: exigirMotivo(entrada.motivo),
      via,
      estado: 'SOLICITADA',
      comunicacionBajaId: via === 'BAJA' ? entrada.comunicacionBajaId : null,
      resumenId: null,
      solicitadoPor: entrada.solicitadoPor,
      solicitadoEn: entrada.ahora,
      version: VERSION_INICIAL_SOLICITUD,
    });
    solicitud.eventos.push(solicitud.eventoSolicitada());
    return solicitud;
  }

  get datos(): Readonly<SolicitudBajaProps> {
    return this.props;
  }

  get id(): string {
    return this.props.id;
  }

  /** Vía RESUMEN: entra como ítem ANULAR del resumen; sigue SOLICITADA hasta que el resumen sale. */
  incluirEnResumen(resumenId: string): void {
    if (this.props.via !== 'RESUMEN' || this.props.estado !== 'SOLICITADA' || this.props.resumenId !== null) {
      throw new TransicionSolicitudBajaInvalidaError(this.props.estado);
    }
    this.props.resumenId = resumenId;
    this.cambiado();
  }

  /** El documento que la lleva (RA o RC) salió con ticket. */
  marcarEnviada(): void {
    this.exigirEstado('SOLICITADA');
    this.props.estado = 'ENVIADA';
    this.cambiado();
  }

  aceptar(): void {
    this.exigirNoFinal();
    this.props.estado = 'ACEPTADA';
    this.cambiado();
  }

  /** El comprobante sigue aceptado. Levanta `fe.baja.rechazada`. */
  rechazar(rechazo: RechazoBaja, ahora: Date): void {
    this.exigirNoFinal();
    this.props.estado = 'RECHAZADA';
    this.cambiado();
    const { tipo, serie, numero } = rechazo.comprobante.datos;
    const carga = {
      solicitud_id: this.props.id,
      comprobante_id: this.props.comprobanteId,
      tipo: CODIGO_SUNAT_POR_TIPO[tipo],
      serie,
      numero,
      via: this.props.via,
      identificador: rechazo.identificador,
      codigo_respuesta: rechazo.codigo,
      descripcion_respuesta: rechazo.descripcion,
    };
    this.eventos.push(bajaRechazada(this.props.version, carga, ahora));
  }

  extraerEventos(): DomainEvent[] {
    const pendientes = this.eventos;
    this.eventos = [];
    return pendientes;
  }

  private eventoSolicitada(): DomainEvent {
    const { id, comprobanteId, via, comunicacionBajaId, version, solicitadoEn } = this.props;
    return bajaSolicitada(version, { solicitud_id: id, comprobante_id: comprobanteId, via, comunicacion_baja_id: comunicacionBajaId }, solicitadoEn);
  }

  private exigirEstado(estado: EstadoSolicitudBaja): void {
    if (this.props.estado !== estado) throw new TransicionSolicitudBajaInvalidaError(this.props.estado);
  }

  private exigirNoFinal(): void {
    if (ESTADOS_FINALES_SOLICITUD.includes(this.props.estado)) throw new TransicionSolicitudBajaInvalidaError(this.props.estado);
  }

  private cambiado(): void {
    this.props.version += 1;
  }
}
