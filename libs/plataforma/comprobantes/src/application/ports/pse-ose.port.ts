import type { DocumentoElectronico } from '../../domain/documento-electronico.js';
import type { AmbienteEmisor } from '../../domain/estado-emisor.js';
import type { RespuestaPse } from '../../domain/respuesta-pse.js';

export interface CredencialesPse {
  url: string | null;
  usuario: string | null;
  /** Leído de la bóveda en el worker al enviar; no se registra en ningún log, error ni evento. */
  token: string;
  ambiente: AmbienteEmisor;
  /** Solo si el proveedor requiere certificado. Leído en el worker; nunca se registra. */
  certificado?: { pfx: Uint8Array; clave: string };
}

/** El comprobante por el que se pregunta al proveedor (spec 56b). `tipo` es el código SUNAT (cat. 01). */
export interface ConsultaCdr {
  ruc: string;
  tipo: string;
  serie: string;
  numero: number;
}

/** Contrato a nivel de comprobante de dominio: un adaptador OSE o SUNAT directo (51b) se agrega sin tocar el dominio. */
export interface PseOsePort {
  /**
   * Nunca lanza por rechazo: RECHAZADO es respuesta. Timeout, red, 5xx, 429 y circuito abierto → ERROR_TECNICO.
   * YA_REGISTRADO: el proveedor ya tenía el comprobante; se pregunta con `consultarCdr` (spec 56b).
   */
  enviarComprobante(credenciales: CredencialesPse, documento: DocumentoElectronico): Promise<RespuestaPse>;
  /**
   * Cómo quedó un comprobante ya enviado: ACEPTADO o RECHAZADO con el CDR, NO_EXISTE, ERROR_TECNICO o, si el
   * proveedor no tiene el servicio en el ambiente del emisor, CONSULTA_NO_DISPONIBLE. Nunca lanza.
   */
  consultarCdr(credenciales: CredencialesPse, consulta: ConsultaCdr): Promise<RespuestaPse>;
}

export interface ResolutorPse {
  /** ProveedorFeInvalidoError si no hay adaptador para el código. */
  para(proveedor: string): PseOsePort;
}
