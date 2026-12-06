import { ConflictError, NotFoundError, ValidationError } from '@vitrina/plataforma/kernel';
import type { EstadoIncidente } from './estados-incidente.js';

/** HTTP 422. La fecha de conocimiento no puede ser posterior al registro. */
export class FechaConocimientoFuturaError extends ValidationError {
  override readonly code = 'FECHA_CONOCIMIENTO_FUTURA';

  constructor() {
    super('La fecha de conocimiento no puede ser futura');
  }
}

/** HTTP 422. Una notificación después de vence_en exige justificar la demora. */
export class JustificacionTardiaRequeridaError extends ValidationError {
  override readonly code = 'JUSTIFICACION_TARDIA_REQUERIDA';

  constructor() {
    super('La notificación a la ANPD fuera del plazo de 48 horas exige una justificación');
  }
}

/** HTTP 422. No se notifica antes de conocer el incidente. */
export class NotificacionAnteriorAlConocimientoError extends ValidationError {
  override readonly code = 'NOTIFICACION_ANTERIOR_AL_CONOCIMIENTO';

  constructor() {
    super('La notificación a la ANPD no puede ser anterior a la fecha de conocimiento');
  }
}

/** HTTP 422. La fecha de notificación no puede ser posterior a su registro. */
export class NotificacionFuturaError extends ValidationError {
  override readonly code = 'NOTIFICACION_FUTURA';

  constructor() {
    super('La fecha de notificación a la ANPD no puede ser futura');
  }
}

/** HTTP 422. Un dato del incidente vacío, demasiado largo o fuera de rango. */
export class DatoIncidenteInvalidoError extends ValidationError {
  override readonly code = 'INCIDENTE_INVALIDO';

  constructor(campo: string, motivo: string) {
    super(`El campo ${campo} ${motivo}`);
  }
}

/** HTTP 422. Un tenant afectado que no existe en ORG. */
export class TenantAfectadoInexistenteError extends ValidationError {
  override readonly code = 'TENANT_AFECTADO_INEXISTENTE';

  constructor() {
    super('Uno de los tenants afectados no existe');
  }
}

/** HTTP 409. La operación no corresponde al estado actual del incidente. */
export class TransicionIncidenteInvalidaError extends ConflictError {
  override readonly code = 'TRANSICION_INCIDENTE_INVALIDA';

  constructor(estado: EstadoIncidente, operacion: string) {
    super(`No se puede ${operacion} un incidente en estado ${estado}`);
  }
}

/** HTTP 409. Otro operador cambió el incidente a la vez (bloqueo optimista). */
export class ConflictoVersionIncidenteError extends ConflictError {
  override readonly code = 'CONFLICTO_VERSION';

  constructor() {
    super('El incidente cambió mientras se editaba; vuelva a cargarlo');
  }
}

/** HTTP 404. No existe en el tenant del operador. */
export class IncidenteNoEncontradoError extends NotFoundError {
  override readonly code = 'INCIDENTE_NO_ENCONTRADO';

  constructor() {
    super('El incidente no existe');
  }
}
