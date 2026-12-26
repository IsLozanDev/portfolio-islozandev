import { ConflictError, NotFoundError, ValidationError } from '@vitrina/plataforma/kernel';

/** HTTP 422. El plazo legal corre desde que llegó el pedido: no puede llegar mañana. */
export class RecepcionFuturaError extends ValidationError {
  override readonly code = 'RECEPCION_FUTURA';

  constructor() {
    super('La fecha de recepción de la solicitud no puede ser futura');
  }
}

/** HTTP 422. Un pedido que llegó por correo se responde por correo. */
export class CorreoTitularRequeridoError extends ValidationError {
  override readonly code = 'CORREO_TITULAR_REQUERIDO';

  constructor() {
    super('Una solicitud recibida por correo exige el correo del titular');
  }
}

export const MOTIVOS_DOCUMENTO_INVALIDO = ['FALTANTE', 'NO_ENCONTRADO', 'CATEGORIA', 'OTRA_ENTIDAD', 'NO_DISPONIBLE'] as const;
export type MotivoDocumentoInvalido = (typeof MOTIVOS_DOCUMENTO_INVALIDO)[number];

const MENSAJES_DOCUMENTO: Readonly<Record<MotivoDocumentoInvalido, string>> = {
  FALTANTE: 'La solicitud exige el documento de identidad del titular',
  NO_ENCONTRADO: 'El documento de identidad no existe',
  CATEGORIA: 'El archivo no es un documento de identidad',
  OTRA_ENTIDAD: 'El documento de identidad no se subió para esta solicitud',
  NO_DISPONIBLE: 'El documento de identidad todavía no está disponible',
};

/** HTTP 422 (TR-CA-218 adaptado). Sin documento, o uno que no es DOCUMENTO_IDENTIDAD de esta solicitud y DISPONIBLE. */
export class DocumentoIdentidadInvalidoError extends ValidationError {
  override readonly code = 'DOCUMENTO_IDENTIDAD_INVALIDO';

  constructor(readonly motivo: MotivoDocumentoInvalido) {
    super(MENSAJES_DOCUMENTO[motivo]);
  }
}

/** HTTP 422. Un dato de la solicitud vacío, corto, demasiado largo o fuera de rango. */
export class DatoArcoInvalidoError extends ValidationError {
  override readonly code = 'ARCO_INVALIDO';

  constructor(campo: string, motivo: string) {
    super(`El campo ${campo} ${motivo}`);
  }
}

/** HTTP 409. El mismo id ya se registró con otros datos: el reintento de un registro debe repetir el pedido. */
export class SolicitudArcoDistintaError extends ConflictError {
  override readonly code = 'SOLICITUD_ARCO_DISTINTA';

  constructor() {
    super('Ya existe una solicitud ARCO con ese id y otros datos');
  }
}

/** HTTP 409. Otro proceso cambió la solicitud a la vez (bloqueo optimista). */
export class ConflictoVersionArcoError extends ConflictError {
  override readonly code = 'CONFLICTO_VERSION';

  constructor() {
    super('La solicitud ARCO cambió mientras se editaba; vuelva a cargarla');
  }
}

/** HTTP 404. No existe en el tenant del actor. */
export class SolicitudArcoNoEncontradaError extends NotFoundError {
  override readonly code = 'SOLICITUD_ARCO_NO_ENCONTRADA';

  constructor() {
    super('La solicitud ARCO no existe');
  }
}

/** HTTP 409. El paso pedido no corresponde al estado de la solicitud (spec 65). */
export class TransicionArcoInvalidaError extends ConflictError {
  override readonly code = 'TRANSICION_ARCO_INVALIDA';

  constructor(estado: string, paso: string) {
    super(`Una solicitud ARCO en estado ${estado} no admite ${paso}`);
  }
}

/** HTTP 409. TR-RN-029: el plazo se prorroga una sola vez. */
export class ProrrogaYaUsadaError extends ConflictError {
  override readonly code = 'PRORROGA_YA_USADA';

  constructor() {
    super('La solicitud ARCO ya se prorrogó una vez');
  }
}

/** HTTP 409. No se prorroga una solicitud con el plazo ya pasado. */
export class SolicitudVencidaError extends ConflictError {
  override readonly code = 'SOLICITUD_ARCO_VENCIDA';

  constructor() {
    super('La solicitud ARCO ya venció: no admite prórroga');
  }
}

/** HTTP 409. Una solicitud EN_EJECUCION se responde después de marcar que el cambio se hizo en los sistemas. */
export class EjecucionPendienteError extends ConflictError {
  override readonly code = 'EJECUCION_PENDIENTE';

  constructor() {
    super('La solicitud ARCO todavía no se marcó como ejecutada');
  }
}

/** HTTP 409. Un ACCESO no se responde mientras un aportante no haya contestado. */
export class AportesPendientesError extends ConflictError {
  override readonly code = 'APORTES_PENDIENTES';

  constructor() {
    super('Hay aportes de datos pendientes: inicie de nuevo la atención para recolectarlos');
  }
}

/** HTTP 409. Con un aporte fallido el compilado queda incompleto: solo se responde con PROCEDE_PARCIAL. */
export class AportesConErrorError extends ConflictError {
  override readonly code = 'APORTES_CON_ERROR';

  constructor() {
    super('Hay aportes de datos con error: reintente la atención o decida PROCEDE_PARCIAL');
  }
}

/** HTTP 422. TR-RF-089: el fundamento de la decisión va de 20 a 2000 caracteres. */
export class FundamentoInvalidoError extends ValidationError {
  override readonly code = 'FUNDAMENTO_INVALIDO';

  constructor(minimo: number, maximo: number) {
    super(`El fundamento de la decisión exige de ${minimo} a ${maximo} caracteres`);
  }
}

/** HTTP 422. TR-RN-029: la prórroga exige una justificación de 20 a 2000 caracteres. */
export class JustificacionProrrogaInvalidaError extends ValidationError {
  override readonly code = 'JUSTIFICACION_PRORROGA_INVALIDA';

  constructor(minimo: number, maximo: number) {
    super(`La justificación de la prórroga exige de ${minimo} a ${maximo} caracteres`);
  }
}

/** HTTP 422. TR-RNF-021: la decisión exige confirmación explícita. */
export class ConfirmacionRequeridaError extends ValidationError {
  override readonly code = 'CONFIRMACION_REQUERIDA';

  constructor() {
    super('La decisión de una solicitud ARCO exige confirmación explícita');
  }
}

/** HTTP 422. TR-RNF-021: la cancelación borra datos del titular y no se revierte. */
export class CancelacionNoConfirmadaError extends ValidationError {
  override readonly code = 'CANCELACION_NO_CONFIRMADA';

  constructor() {
    super('La ejecución de una cancelación ARCO es irreversible y exige confirmación explícita');
  }
}
