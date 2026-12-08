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
