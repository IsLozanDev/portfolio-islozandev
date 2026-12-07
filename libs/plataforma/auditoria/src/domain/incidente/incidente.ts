import { AggregateRoot } from '@vitrina/plataforma/kernel';
import { EVENTOS_AUD, type IncidentePorVencer, type IncidenteRegistrado } from '../eventos.js';
import {
  DatoIncidenteInvalidoError,
  FechaConocimientoFuturaError,
  JustificacionTardiaRequeridaError,
  NotificacionAnteriorAlConocimientoError,
  NotificacionFuturaError,
  TransicionIncidenteInvalidaError,
} from './errores-incidente.js';
import {
  ESTADOS_FINALES,
  ESTADOS_NOTIFICADOS,
  LONGITUD_MAXIMA_DESCRIPCION,
  LONGITUD_MAXIMA_JUSTIFICACION,
  LONGITUD_MAXIMA_MEDIDAS,
  LONGITUD_MAXIMA_MOTIVO_DESCARTE,
  PLAZO_NOTIFICACION_HORAS,
  UMBRALES_ALERTA_HORAS,
  type EstadoIncidente,
  type OrigenIncidente,
  type UmbralAlerta,
} from './estados-incidente.js';

export const AGREGADO_INCIDENTE = 'incidente';
const VERSION_ESQUEMA = 1;
const MILISEGUNDOS_POR_HORA = 3_600_000;

export interface AlertaEmitida {
  umbralHoras: UmbralAlerta;
  emitidaEn: Date;
}

export interface IncidenteProps {
  tenantId: string;
  codigo: string;
  origen: OrigenIncidente;
  eventoOrigenId: string | null;
  fechaConocimiento: Date | null;
  descripcion: string;
  categoriasDatos: string[];
  titularesEstimados: number | null;
  medidas: string | null;
  estado: EstadoIncidente;
  notificadoAnpdEn: Date | null;
  justificacionTardia: string | null;
  motivoDescarte: string | null;
  registradoPor: string | null;
  creadoEn: Date;
  modificadoEn: Date | null;
  tenantsAfectados: string[];
  alertas: AlertaEmitida[];
}

/** Lo que el operador completa y corrige mientras el incidente sigue vivo (TR-RF-091). */
export interface DatosEditables {
  categoriasDatos: string[];
  titularesEstimados: number | null;
  medidas: string | null;
}

export interface DatosRegistro extends DatosEditables {
  id: string;
  tenantId: string;
  codigo: string;
  fechaConocimiento: Date;
  descripcion: string;
  tenantsAfectados: string[];
  /** Usuario del token; null si no hay actor. */
  registradoPor: string | null;
  ahora: Date;
}

export interface DatosBorradorIntegridad {
  id: string;
  tenantId: string;
  codigo: string;
  eventoOrigenId: string;
  tenantAfectadoId: string;
  descripcion: string;
  ahora: Date;
}

/** `descripcion` y los editables, si llegan, reemplazan los del borrador. */
export interface Confirmacion extends Partial<DatosEditables> {
  fechaConocimiento: Date;
  descripcion?: string;
}

/**
 * Incidente de seguridad de datos de la plataforma (TR-RF-091, TR-RN-048). Vive en el tenant operador y afecta a uno o
 * varios tenants. Desde la fecha de conocimiento corren 48 h para notificarlo a la ANPD.
 */
export class Incidente extends AggregateRoot {
  private constructor(
    id: string,
    version: number,
    private readonly props: IncidenteProps,
  ) {
    super(id, version);
  }

  /** Registro manual: nace ABIERTO y el plazo empieza a correr. */
  static registrar(datos: DatosRegistro): Incidente {
    exigirConocimientoPasado(datos.fechaConocimiento, datos.ahora);
    exigirTenantsAfectados(datos.tenantsAfectados);
    const incidente = new Incidente(datos.id, 0, {
      tenantId: datos.tenantId,
      codigo: datos.codigo,
      origen: 'MANUAL',
      eventoOrigenId: null,
      fechaConocimiento: datos.fechaConocimiento,
      descripcion: textoObligatorio('descripcion', datos.descripcion, LONGITUD_MAXIMA_DESCRIPCION),
      ...editablesValidos(datos),
      estado: 'ABIERTO',
      notificadoAnpdEn: null,
      justificacionTardia: null,
      motivoDescarte: null,
      registradoPor: datos.registradoPor,
      creadoEn: datos.ahora,
      modificadoEn: null,
      tenantsAfectados: [...new Set(datos.tenantsAfectados)],
      alertas: [],
    });
    incidente.publicarRegistrado();
    return incidente;
  }

  /** `aud.integridad.rota`: un BORRADOR sin plazo hasta que un operador confirme que afectó datos personales. */
  static crearBorradorPorIntegridad(datos: DatosBorradorIntegridad): Incidente {
    const borrador = new Incidente(datos.id, 0, {
      tenantId: datos.tenantId,
      codigo: datos.codigo,
      origen: 'INTEGRIDAD',
      eventoOrigenId: datos.eventoOrigenId,
      fechaConocimiento: null,
      descripcion: textoObligatorio('descripcion', datos.descripcion, LONGITUD_MAXIMA_DESCRIPCION),
      categoriasDatos: [],
      titularesEstimados: null,
      medidas: null,
      estado: 'BORRADOR',
      notificadoAnpdEn: null,
      justificacionTardia: null,
      motivoDescarte: null,
      registradoPor: null,
      creadoEn: datos.ahora,
      modificadoEn: null,
      tenantsAfectados: [datos.tenantAfectadoId],
      alertas: [],
    });
    // Sin evento, pero se guarda con versión 1 como todo incidente nuevo (CHECK version >= 1).
    borrador.bumpVersion();
    return borrador;
  }

  static reconstituir(id: string, version: number, props: IncidenteProps): Incidente {
    return new Incidente(id, version, { ...props, categoriasDatos: [...props.categoriasDatos], tenantsAfectados: [...props.tenantsAfectados], alertas: [...props.alertas] });
  }

  /** BORRADOR → ABIERTO: el plazo corre desde la fecha de conocimiento que fija el operador. */
  confirmar(confirmacion: Confirmacion, ahora: Date): void {
    this.exigirEstado(['BORRADOR'], 'confirmar');
    exigirConocimientoPasado(confirmacion.fechaConocimiento, ahora);
    const descripcion = confirmacion.descripcion ?? this.props.descripcion;
    const editables = editablesValidos({
      categoriasDatos: confirmacion.categoriasDatos ?? this.props.categoriasDatos,
      titularesEstimados: confirmacion.titularesEstimados !== undefined ? confirmacion.titularesEstimados : this.props.titularesEstimados,
      medidas: confirmacion.medidas !== undefined ? confirmacion.medidas : this.props.medidas,
    });
    Object.assign(this.props, {
      descripcion: textoObligatorio('descripcion', descripcion, LONGITUD_MAXIMA_DESCRIPCION),
      ...editables,
      fechaConocimiento: confirmacion.fechaConocimiento,
      estado: 'ABIERTO',
      modificadoEn: ahora,
    });
    this.publicarRegistrado();
  }

  /** BORRADOR → DESCARTADO: la ruptura no afectó datos personales. Nunca corre plazo ni sale alerta. */
  descartar(motivo: string, ahora: Date): void {
    this.exigirEstado(['BORRADOR'], 'descartar');
    this.props.motivoDescarte = textoObligatorio('motivo', motivo, LONGITUD_MAXIMA_MOTIVO_DESCARTE);
    this.props.estado = 'DESCARTADO';
    this.props.modificadoEn = ahora;
    this.bumpVersion();
  }

  registrarMedidas(datos: DatosEditables, ahora: Date): void {
    if (ESTADOS_FINALES.includes(this.props.estado)) throw new TransicionIncidenteInvalidaError(this.props.estado, 'registrar medidas en');
    Object.assign(this.props, editablesValidos(datos), { modificadoEn: ahora });
    this.bumpVersion();
  }

  /** ABIERTO → NOTIFICADO, o NOTIFICADO_FUERA_DE_PLAZO con justificación si pasó de vence_en. */
  registrarNotificacionAnpd(notificadoEn: Date, justificacion: string | null, ahora: Date): void {
    this.exigirEstado(['ABIERTO'], 'registrar la notificación de');
    const fechaConocimiento = this.fechaConocimientoVigente();
    if (notificadoEn.getTime() < fechaConocimiento.getTime()) throw new NotificacionAnteriorAlConocimientoError();
    if (notificadoEn.getTime() > ahora.getTime()) throw new NotificacionFuturaError();
    const fueraDePlazo = notificadoEn.getTime() > vencimientoDe(fechaConocimiento).getTime();
    if (fueraDePlazo && !justificacion?.trim()) throw new JustificacionTardiaRequeridaError();
    Object.assign(this.props, {
      notificadoAnpdEn: notificadoEn,
      justificacionTardia: fueraDePlazo ? textoObligatorio('justificacion', justificacion ?? '', LONGITUD_MAXIMA_JUSTIFICACION) : null,
      estado: fueraDePlazo ? 'NOTIFICADO_FUERA_DE_PLAZO' : 'NOTIFICADO',
      modificadoEn: ahora,
    });
    this.bumpVersion();
  }

  cerrar(ahora: Date): void {
    this.exigirEstado(ESTADOS_NOTIFICADOS, 'cerrar');
    this.props.estado = 'CERRADO';
    this.props.modificadoEn = ahora;
    this.bumpVersion();
  }

  /** Umbrales de 24, 40 y 48 h ya cruzados cuya alerta no salió. Solo un incidente ABIERTO tiene plazo corriendo. */
  umbralesCruzados(ahora: Date): UmbralAlerta[] {
    if (this.props.estado !== 'ABIERTO' || !this.props.fechaConocimiento) return [];
    const horasTranscurridas = (ahora.getTime() - this.props.fechaConocimiento.getTime()) / MILISEGUNDOS_POR_HORA;
    const emitidos = new Set(this.props.alertas.map((alerta) => alerta.umbralHoras));
    return UMBRALES_ALERTA_HORAS.filter((umbral) => horasTranscurridas >= umbral && !emitidos.has(umbral));
  }

  /** Deja la alerta del umbral y publica `aud.incidente.por_vencer`. Devuelve false si ya no corresponde. */
  emitirAlerta(umbral: UmbralAlerta, ahora: Date): boolean {
    if (!this.umbralesCruzados(ahora).includes(umbral)) return false;
    this.props.alertas.push({ umbralHoras: umbral, emitidaEn: ahora });
    const payload: IncidentePorVencer = {
      incidente_id: this.id,
      codigo: this.props.codigo,
      estado: this.props.estado,
      umbral_horas: umbral,
      vence_en: this.vencimientoVigente().toISOString(),
    };
    this.raise({ eventType: EVENTOS_AUD.incidentePorVencer, aggregateType: AGREGADO_INCIDENTE, schemaVersion: VERSION_ESQUEMA, payload });
    return true;
  }

  /** Horas que faltan para vence_en (negativas si venció); null si el plazo no corre o ya se notificó. */
  horasRestantes(ahora: Date): number | null {
    if (this.props.estado !== 'ABIERTO' || !this.venceEn) return null;
    return (this.venceEn.getTime() - ahora.getTime()) / MILISEGUNDOS_POR_HORA;
  }

  get venceEn(): Date | null {
    return this.props.fechaConocimiento ? vencimientoDe(this.props.fechaConocimiento) : null;
  }

  get datos(): Readonly<IncidenteProps> {
    return this.props;
  }

  private publicarRegistrado(): void {
    const payload: IncidenteRegistrado = {
      incidente_id: this.id,
      codigo: this.props.codigo,
      estado: this.props.estado,
      tenants_afectados: [...this.props.tenantsAfectados],
      vence_en: this.vencimientoVigente().toISOString(),
    };
    this.raise({ eventType: EVENTOS_AUD.incidenteRegistrado, aggregateType: AGREGADO_INCIDENTE, schemaVersion: VERSION_ESQUEMA, payload });
  }

  private exigirEstado(permitidos: readonly EstadoIncidente[], operacion: string): void {
    if (!permitidos.includes(this.props.estado)) throw new TransicionIncidenteInvalidaError(this.props.estado, operacion);
  }

  private fechaConocimientoVigente(): Date {
    if (!this.props.fechaConocimiento) throw new TransicionIncidenteInvalidaError(this.props.estado, 'calcular el plazo de');
    return this.props.fechaConocimiento;
  }

  private vencimientoVigente(): Date {
    return vencimientoDe(this.fechaConocimientoVigente());
  }
}

/** 48 h corridas, no hábiles: la misma cuenta que la columna generada vence_en. */
export function vencimientoDe(fechaConocimiento: Date): Date {
  return new Date(fechaConocimiento.getTime() + PLAZO_NOTIFICACION_HORAS * MILISEGUNDOS_POR_HORA);
}

function exigirConocimientoPasado(fechaConocimiento: Date, ahora: Date): void {
  if (fechaConocimiento.getTime() > ahora.getTime()) throw new FechaConocimientoFuturaError();
}

function exigirTenantsAfectados(tenantsAfectados: readonly string[]): void {
  if (tenantsAfectados.length === 0) throw new DatoIncidenteInvalidoError('tenants_afectados', 'debe tener al menos un tenant');
}

function editablesValidos(datos: DatosEditables): DatosEditables {
  if (datos.titularesEstimados !== null && !(Number.isInteger(datos.titularesEstimados) && datos.titularesEstimados >= 0)) {
    throw new DatoIncidenteInvalidoError('titulares_estimados', 'debe ser un entero mayor o igual a cero');
  }
  const categoriasDatos = [...new Set(datos.categoriasDatos.map((categoria) => categoria.trim()))];
  if (categoriasDatos.some((categoria) => categoria.length === 0)) throw new DatoIncidenteInvalidoError('categorias_datos', 'no admite categorías vacías');
  const medidas = datos.medidas?.trim() ? textoObligatorio('medidas', datos.medidas, LONGITUD_MAXIMA_MEDIDAS) : null;
  return { categoriasDatos, titularesEstimados: datos.titularesEstimados, medidas };
}

function textoObligatorio(campo: string, valor: string, maximo: number): string {
  const limpio = valor.trim();
  if (limpio.length === 0) throw new DatoIncidenteInvalidoError(campo, 'es obligatorio');
  if (limpio.length > maximo) throw new DatoIncidenteInvalidoError(campo, `admite hasta ${maximo} caracteres`);
  return limpio;
}
