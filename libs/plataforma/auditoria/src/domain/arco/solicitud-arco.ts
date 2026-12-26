import { AggregateRoot } from '@vitrina/plataforma/kernel';
import { EVENTOS_AUD, type ArcoEjecucionAprobada, type ArcoPorVencer, type ArcoRespondida, type ArcoSolicitado } from '../eventos.js';
import { enPlazo } from './cumplimiento-arco.js';
import {
  esFavorable,
  LONGITUD_MAXIMA_FUNDAMENTO,
  LONGITUD_MAXIMA_JUSTIFICACION_PRORROGA,
  LONGITUD_MINIMA_FUNDAMENTO,
  LONGITUD_MINIMA_JUSTIFICACION_PRORROGA,
  pasaPorEjecucion,
  type DecisionArco,
} from './decision-arco.js';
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
import {
  CorreoTitularRequeridoError,
  DatoArcoInvalidoError,
  DocumentoIdentidadInvalidoError,
  EjecucionPendienteError,
  FundamentoInvalidoError,
  JustificacionProrrogaInvalidaError,
  ProrrogaYaUsadaError,
  RecepcionFuturaError,
  SolicitudVencidaError,
  TransicionArcoInvalidaError,
} from './errores-arco.js';
import { fechaEnPeru } from './numero-arco.js';
import { diasRestantesEnAlerta, fechaDeAlerta, type PlazoArco } from './plazo-arco.js';

export const AGREGADO_SOLICITUD_ARCO = 'solicitud_arco';
const VERSION_ESQUEMA = 1;
const LONGITUD_MINIMA_TEXTO = 1;

/** Cómo se nombra cada paso en el mensaje de una transición inválida. */
const PASOS_ARCO = {
  iniciarAtencion: 'iniciar la atención',
  decidir: 'una decisión',
  marcarEjecutada: 'marcar la ejecución',
  ejecutarCancelacion: 'la ejecución de la cancelación',
  prorrogar: 'una prórroga',
  responder: 'la respuesta',
} as const;
type PasoArco = (typeof PASOS_ARCO)[keyof typeof PASOS_ARCO];

/** Eventos que avisan a los sistemas que apliquen el cambio aprobado. La cancelación publica el suyo al ejecutarse. */
const EVENTOS_DE_EJECUCION: Readonly<Partial<Record<DerechoArco, string>>> = {
  RECTIFICACION: EVENTOS_AUD.arcoRectificacionAprobada,
  OPOSICION: EVENTOS_AUD.arcoOposicionAprobada,
};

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

export interface DecisionTomada {
  decision: DecisionArco;
  fundamento: string;
  decididaEn: Date;
  /** Usuario del token; null si no hay actor. */
  decididaPor: string | null;
}

export interface ProrrogaArco {
  justificacion: string;
  prorrogadaEn: Date;
  /** El vencimiento antes de prorrogar, `YYYY-MM-DD`. */
  venceOriginalEn: string;
}

/** Lo que el responsable de datos va dejando al atender la solicitud (spec 65). */
export interface AtencionArco {
  iniciadaEn: Date | null;
  decision: DecisionTomada | null;
  ejecutadaEn: Date | null;
  prorroga: ProrrogaArco | null;
  /** `YYYY-MM-DD` en hora de Perú: se compara directo con el vencimiento. */
  respondidaEn: string | null;
  /** El compilado de un ACCESO en ARC. */
  compiladoArchivoId: string | null;
}

const ATENCION_SIN_INICIAR: Readonly<AtencionArco> = {
  iniciadaEn: null,
  decision: null,
  ejecutadaEn: null,
  prorroga: null,
  respondidaEn: null,
  compiladoArchivoId: null,
};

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
  atencion: AtencionArco;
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
 * Solicitud de derechos ARCO (TR-RF-088, TR-RF-089) que registra y atiende el responsable de datos del tenant. El plazo
 * en días hábiles se copia al registrar: un cambio posterior del parámetro no la mueve.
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
      atencion: { ...ATENCION_SIN_INICIAR },
    });
    solicitud.publicarSolicitada();
    return solicitud;
  }

  static reconstituir(id: string, version: number, props: SolicitudArcoProps): SolicitudArco {
    return new SolicitudArco(id, version, {
      ...props,
      titular: { ...props.titular },
      plazo: { ...props.plazo },
      alertas: [...props.alertas],
      atencion: { ...props.atencion },
    });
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

  /** REGISTRADA → EN_ATENCION. Repetirlo EN_ATENCION no cambia el estado: sirve para recolectar de nuevo los aportes. */
  iniciarAtencion(ahora: Date): void {
    if (this.props.estado !== 'REGISTRADA' && this.props.estado !== 'EN_ATENCION') throw this.transicionInvalida(PASOS_ARCO.iniciarAtencion);
    this.props.estado = 'EN_ATENCION';
    this.props.atencion.iniciadaEn ??= ahora;
    this.marcarCambio(ahora);
  }

  /**
   * Solo EN_ATENCION. IMPROCEDENTE responde en el mismo paso; una decisión favorable deja el ACCESO listo para responder
   * y manda los demás derechos a EN_EJECUCION. Un ACCESO se puede volver a decidir mientras no se responda.
   */
  decidir(decision: DecisionArco, fundamento: string, actorId: string | null, ahora: Date): DecisionTomada {
    if (this.props.estado !== 'EN_ATENCION') throw this.transicionInvalida(PASOS_ARCO.decidir);
    const tomada: DecisionTomada = { decision, fundamento: fundamentoValido(fundamento), decididaEn: ahora, decididaPor: actorId };
    this.props.atencion.decision = tomada;
    this.aplicarDecision(decision, ahora);
    return tomada;
  }

  /**
   * El responsable confirma que el cambio aprobado ya se hizo en los sistemas. Una CANCELACION no se marca a mano: la
   * ejecutan los ejecutores de plataforma (spec 68), para que no se responda sin haber borrado.
   */
  marcarEjecutada(ahora: Date): void {
    if (this.props.derecho === 'CANCELACION' || !this.ejecucionPendiente()) throw this.transicionInvalida(PASOS_ARCO.marcarEjecutada);
    this.props.atencion.ejecutadaEn = ahora;
    this.marcarCambio(ahora);
  }

  /** Una CANCELACION decidida PROCEDE o PROCEDE_PARCIAL, EN_EJECUCION y sin ejecutar todavía. */
  puedeEjecutarCancelacion(): boolean {
    const decision = this.props.atencion.decision?.decision;
    return this.props.derecho === 'CANCELACION' && this.ejecucionPendiente() && decision !== undefined && esFavorable(decision);
  }

  /**
   * Un intento de ejecutar la cancelación. El primero publica `persona.cancelacion_aprobada` para los productos; los
   * reintentos solo ganan el bloqueo optimista.
   */
  intentarCancelacion(primerIntento: boolean, ahora: Date): void {
    this.exigirCancelacionEjecutable();
    this.props.modificadoEn = ahora;
    if (!primerIntento) return this.bumpVersion();
    const payload: ArcoEjecucionAprobada = { solicitud_id: this.id, numero: this.props.numero, persona_titular_id: this.props.personaTitularId };
    this.raise({ eventType: EVENTOS_AUD.personaCancelacionAprobada, aggregateType: AGREGADO_SOLICITUD_ARCO, schemaVersion: VERSION_ESQUEMA, payload });
  }

  /** Todos los ejecutores dieron un resultado final: la solicitud queda lista para responder. */
  completarCancelacion(ahora: Date): void {
    this.exigirCancelacionEjecutable();
    this.props.atencion.ejecutadaEn = ahora;
    this.marcarCambio(ahora);
  }

  /**
   * TR-RN-029: una sola vez, en una solicitud abierta y no vencida. `nuevoPlazo` trae el vencimiento y las fechas de
   * alerta del tramo de prórroga; las alertas ya emitidas se olvidan para que vuelvan a salir sobre ese tramo.
   */
  prorrogar(justificacion: string, nuevoPlazo: PlazoArco, ahora: Date): void {
    if (!this.estaAbierta) throw this.transicionInvalida(PASOS_ARCO.prorrogar);
    if (this.props.atencion.prorroga) throw new ProrrogaYaUsadaError();
    if (this.vencidaAl(fechaEnPeru(ahora))) throw new SolicitudVencidaError();
    this.props.atencion.prorroga = { justificacion: justificacionValida(justificacion), prorrogadaEn: ahora, venceOriginalEn: this.props.plazo.venceEn };
    this.props.plazo = { ...nuevoPlazo };
    this.props.alertas = [];
    this.marcarCambio(ahora);
  }

  /**
   * La decisión con que se responde. Un ACCESO se responde EN_ATENCION ya decidido; los demás derechos, EN_EJECUCION y
   * con la ejecución marcada.
   */
  exigirRespondible(): DecisionTomada {
    const { estado, atencion } = this.props;
    const respondible = estado === 'EN_ATENCION' || estado === 'EN_EJECUCION';
    if (!respondible || !atencion.decision) throw this.transicionInvalida(PASOS_ARCO.responder);
    if (estado === 'EN_EJECUCION' && !atencion.ejecutadaEn) throw new EjecucionPendienteError();
    return atencion.decision;
  }

  /** Queda RESPONDIDA y publica `arco.respondida`. `compiladoArchivoId` solo en un ACCESO. */
  responder(compiladoArchivoId: string | null, ahora: Date): void {
    const { decision } = this.exigirRespondible();
    this.props.atencion.compiladoArchivoId = compiladoArchivoId;
    this.cerrarConRespuesta('RESPONDIDA', decision, ahora);
  }

  get datos(): Readonly<SolicitudArcoProps> {
    return this.props;
  }

  private publicarSolicitada(): void {
    const payload: ArcoSolicitado = { solicitud_id: this.id, numero: this.props.numero, derecho: this.props.derecho, vence_en: this.props.plazo.venceEn };
    this.raise({ eventType: EVENTOS_AUD.arcoSolicitado, aggregateType: AGREGADO_SOLICITUD_ARCO, schemaVersion: VERSION_ESQUEMA, payload });
  }

  /** Estado final con la fecha de respuesta en hora de Perú y `arco.respondida`, sin fundamento ni aportes (TR-RNF-026). */
  private cerrarConRespuesta(estado: 'RESPONDIDA' | 'IMPROCEDENTE', decision: DecisionArco, ahora: Date): void {
    const respondidaEn = fechaEnPeru(ahora);
    this.props.estado = estado;
    this.props.atencion.respondidaEn = respondidaEn;
    this.props.modificadoEn = ahora;
    const payload: ArcoRespondida = {
      solicitud_id: this.id,
      numero: this.props.numero,
      derecho: this.props.derecho,
      decision,
      en_plazo: enPlazo(respondidaEn, this.props.plazo.venceEn),
    };
    this.raise({ eventType: EVENTOS_AUD.arcoRespondida, aggregateType: AGREGADO_SOLICITUD_ARCO, schemaVersion: VERSION_ESQUEMA, payload });
  }

  private aplicarDecision(decision: DecisionArco, ahora: Date): void {
    if (!esFavorable(decision)) return this.cerrarConRespuesta('IMPROCEDENTE', decision, ahora);
    if (pasaPorEjecucion(this.props.derecho)) return this.pasarAEjecucion(ahora);
    this.marcarCambio(ahora);
  }

  private pasarAEjecucion(ahora: Date): void {
    this.props.estado = 'EN_EJECUCION';
    const eventType = EVENTOS_DE_EJECUCION[this.props.derecho];
    if (!eventType) return this.marcarCambio(ahora);
    this.props.modificadoEn = ahora;
    const payload: ArcoEjecucionAprobada = { solicitud_id: this.id, numero: this.props.numero, persona_titular_id: this.props.personaTitularId };
    this.raise({ eventType, aggregateType: AGREGADO_SOLICITUD_ARCO, schemaVersion: VERSION_ESQUEMA, payload });
  }

  /** Un cambio sin evento también debe ganar el bloqueo optimista. */
  private marcarCambio(ahora: Date): void {
    this.props.modificadoEn = ahora;
    this.bumpVersion();
  }

  private ejecucionPendiente(): boolean {
    return this.props.estado === 'EN_EJECUCION' && !this.props.atencion.ejecutadaEn;
  }

  private exigirCancelacionEjecutable(): void {
    if (!this.puedeEjecutarCancelacion()) throw this.transicionInvalida(PASOS_ARCO.ejecutarCancelacion);
  }

  private transicionInvalida(paso: PasoArco): TransicionArcoInvalidaError {
    return new TransicionArcoInvalidaError(this.props.estado, paso);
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

function fundamentoValido(fundamento: string): string {
  const limpio = fundamento.trim();
  if (limpio.length < LONGITUD_MINIMA_FUNDAMENTO || limpio.length > LONGITUD_MAXIMA_FUNDAMENTO) {
    throw new FundamentoInvalidoError(LONGITUD_MINIMA_FUNDAMENTO, LONGITUD_MAXIMA_FUNDAMENTO);
  }
  return limpio;
}

function justificacionValida(justificacion: string): string {
  const limpia = justificacion.trim();
  if (limpia.length < LONGITUD_MINIMA_JUSTIFICACION_PRORROGA || limpia.length > LONGITUD_MAXIMA_JUSTIFICACION_PRORROGA) {
    throw new JustificacionProrrogaInvalidaError(LONGITUD_MINIMA_JUSTIFICACION_PRORROGA, LONGITUD_MAXIMA_JUSTIFICACION_PRORROGA);
  }
  return limpia;
}

function textoValido(campo: string, valor: string, minimo: number, maximo: number): string {
  const limpio = valor.trim();
  if (limpio.length < minimo) throw new DatoArcoInvalidoError(campo, `exige al menos ${minimo} caracteres`);
  if (limpio.length > maximo) throw new DatoArcoInvalidoError(campo, `admite hasta ${maximo} caracteres`);
  return limpio;
}
