import type { DocumentoElectronico, TipoDocumentoElectronico } from '../../domain/documento-electronico.js';
import type { AmbienteEmisor } from '../../domain/estado-emisor.js';
import type { LineaResumen } from '../../domain/resumen/item-resumen.js';
import type { RespuestaEnvioAsincrono, RespuestaPse } from '../../domain/respuesta-pse.js';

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

/** Spec 55: el emisor en la cabecera de SummaryDocuments y VoidedDocuments. */
export interface EmisorEnvioAsincrono {
  ruc: string;
  razonSocial: string;
}

/** Un comprobante ADICIONAR del resumen que aún no tiene su XML firmado. */
export interface ComprobantePorFirmar {
  comprobanteId: string;
  documento: DocumentoElectronico;
}

/** Spec 55: el resumen diario (RC) listo para `sendSummary`. Las fechas son `YYYY-MM-DD`. */
export interface DocumentoResumen {
  /** «RC-20261209-1». */
  identificador: string;
  /** La de los comprobantes (ReferenceDate). */
  fechaEmision: string;
  /** La del identificador (IssueDate). */
  fechaGeneracion: string;
  emisor: EmisorEnvioAsincrono;
  lineas: LineaResumen[];
  porFirmar: ComprobantePorFirmar[];
}

export interface LineaBaja {
  numeroLinea: number;
  tipo: TipoDocumentoElectronico;
  serie: string;
  numero: number;
  motivo: string;
}

/** Spec 55: la comunicación de baja (RA) lista para `sendSummary`. */
export interface DocumentoBaja {
  /** «RA-20261209-1». */
  identificador: string;
  fechaEmision: string;
  fechaGeneracion: string;
  emisor: EmisorEnvioAsincrono;
  lineas: LineaBaja[];
}

/** Spec 55: el ticket de `sendSummary`, con el RUC del emisor para el usuario SOL. */
export interface ConsultaTicket {
  ruc: string;
  ticket: string;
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
  /**
   * Spec 55: firma el resumen (y los comprobantes de `porFirmar`), lo comprime y lo manda por `sendSummary`. Nunca
   * lanza: TICKET, RECHAZADO, ERROR_TECNICO, CREDENCIAL_INVALIDA o, si el proveedor no lo tiene, NO_SOPORTADO.
   */
  enviarResumen(credenciales: CredencialesPse, resumen: DocumentoResumen): Promise<RespuestaEnvioAsincrono>;
  /** Spec 55: como `enviarResumen`, con la comunicación de baja. */
  enviarBaja(credenciales: CredencialesPse, baja: DocumentoBaja): Promise<RespuestaEnvioAsincrono>;
  /** Spec 55: `getStatus` del ticket. ACEPTADO (o con observaciones) o RECHAZADO con el CDR, EN_PROCESO o ERROR_TECNICO. */
  consultarTicket(credenciales: CredencialesPse, consulta: ConsultaTicket): Promise<RespuestaPse>;
}

export interface ResolutorPse {
  /** ProveedorFeInvalidoError si no hay adaptador para el código. */
  para(proveedor: string): PseOsePort;
}
