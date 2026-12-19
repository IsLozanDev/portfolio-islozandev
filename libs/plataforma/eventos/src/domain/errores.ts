import { ConflictError, NotFoundError, ValidationError } from '@vitrina/plataforma/kernel';

export class NombreConsumidorInvalidoError extends ValidationError {
  override readonly code = 'CONSUMIDOR_INVALIDO';

  constructor(nombre: string) {
    super(`El consumidor «${nombre}» debe tener de 3 a 40 minúsculas, dígitos o guiones y empezar con letra`);
  }
}

export class IntentosInvalidosError extends ValidationError {
  override readonly code = 'INTENTOS_INVALIDOS';

  constructor() {
    super('Los intentos de un fallo deben ser un entero mayor que 0');
  }
}

export class EventoNoFallidoError extends ConflictError {
  override readonly code = 'NO_FALLIDO';

  constructor() {
    super('Solo se reprocesa un evento en estado FALLIDO');
  }
}

export class SuscripcionDuplicadaError extends ConflictError {
  override readonly code = 'SUSCRIPCION_DUPLICADA';

  constructor(consumidor: string, eventType: string) {
    super(`El consumidor «${consumidor}» ya está suscrito a ${eventType}`);
  }
}

/** El CLI y el manifiesto no escriben nada si una sola declaración se rechaza (TR-RF-094). */
export class EsquemasRechazadosError extends ConflictError {
  override readonly code = 'ESQUEMAS_RECHAZADOS';

  constructor(readonly rechazos: readonly string[]) {
    super(`Esquemas de evento rechazados: ${rechazos.join('; ')}`);
  }
}

export class EsquemasSinRegistrarError extends ConflictError {
  override readonly code = 'ESQUEMAS_SIN_REGISTRAR';

  constructor(readonly diferencias: readonly string[]) {
    super(`El código declara esquemas que sync.esquema_evento no tiene iguales: ${diferencias.join(', ')}. Corre eventos:registrar`);
  }
}

export class SuscripcionSinDeclararError extends ConflictError {
  override readonly code = 'SUSCRIPCION_SIN_DECLARAR';

  constructor(readonly suscripciones: readonly string[]) {
    super(`Hay consumidores suscritos a tipos de evento sin declarar: ${suscripciones.join(', ')}`);
  }
}

export class TipoDeEventoNoEncontradoError extends NotFoundError {
  override readonly code = 'TIPO_DE_EVENTO_NO_ENCONTRADO';

  constructor(tipo: string) {
    super(`No hay un tipo de evento «${tipo}» en el catálogo`);
  }
}
