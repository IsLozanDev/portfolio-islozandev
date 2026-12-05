import type {
  ComprobantePorFirmar,
  ConsultaCdr,
  ConsultaTicket,
  CredencialesPse,
  DocumentoBaja,
  DocumentoResumen,
  PseOsePort,
} from '../../../application/ports/pse-ose.port.js';
import type { DocumentoElectronico } from '../../../domain/documento-electronico.js';
import { nombreArchivoCpe } from '../../../domain/entrega/nombre-adjunto.js';
import type { FirmaComprobante, RespuestaEnvioAsincrono, RespuestaPse } from '../../../domain/respuesta-pse.js';
import { nombreArchivoEnvioAsincrono, nombreArchivoSunat } from '../../sunat/generar-xml-firmado.js';
import { comprimir, PREFIJO_CDR } from '../sunat/zip-sunat.js';

/** Tokens que fuerzan un resultado; cualquier otro acepta. */
export const TOKEN_SIMULAR_RECHAZO = 'SIMULAR_RECHAZO';
export const TOKEN_SIMULAR_ERROR = 'SIMULAR_ERROR';
export const TOKEN_SIMULAR_OBSERVACION = 'SIMULAR_OBSERVACION';
export const TOKEN_SIMULAR_CREDENCIAL = 'SIMULAR_CREDENCIAL';
/** Spec 56b: el envío responde `1033` y la consulta devuelve el CDR aceptado. */
export const TOKEN_SIMULAR_YA_REGISTRADO = 'SIMULAR_YA_REGISTRADO';
/** Spec 56b: el envío responde `1033` y la consulta responde que el comprobante no existe. */
export const TOKEN_SIMULAR_NO_EXISTE = 'SIMULAR_NO_EXISTE';
/** El código de rechazo que usa SUNAT para un comprobante ya informado. */
export const CODIGO_RECHAZO_SIMULADO = '2800';
/** Una observación de SUNAT (4000 o mayor) que no impide aceptar. */
export const OBSERVACION_SIMULADA = '4252 - Observación simulada';
const CODIGO_CREDENCIAL_SIMULADA = '0102';
const CODIGO_YA_REGISTRADO_SIMULADO = '1033';
const CODIGO_NO_EXISTE_SIMULADO = '0011';
const DESCRIPCION_RECHAZO = 'Rechazo simulado';
const DESCRIPCION_ERROR = 'Error técnico simulado';
const DESCRIPCION_CREDENCIAL = 'Usuario o contraseña incorrectos (simulado)';
const DESCRIPCION_YA_REGISTRADO = 'El comprobante fue registrado previamente (simulado)';
const DESCRIPCION_NO_EXISTE = 'El comprobante de pago electrónico no existe (simulado)';
const CODIGO_ERROR_SIMULADO = 'SIMULADO';
/** Spec 55: el ticket se queda en proceso en cada consulta. */
export const TOKEN_SIMULAR_EN_PROCESO = 'SIMULAR_EN_PROCESO';
/** Spec 55: el rechazo de un resumen o una baja llega en el CDR del ticket, como en SUNAT. */
export const CODIGO_RECHAZO_RESUMEN_SIMULADO = '2072';
const CODIGO_EN_PROCESO_SIMULADO = '98';
const PREFIJO_TICKET_SIMULADO = 'SIM-';
const CODIGO_ACEPTADO = '0';
const codificador = new TextEncoder();

/** Hash ficticio y estable del comprobante, para que la vista y los logs tengan algo que mostrar. */
function hashFicticio(documento: DocumentoElectronico): string {
  return Buffer.from(`${documento.emisor.ruc}-${documento.tipo}-${documento.serie}-${documento.numero}`).toString('base64');
}

/** CDR pequeño y sin firma, con la forma del de SUNAT: el envío lo guarda en ARC igual que el real. */
function cdrFicticio(nombre: string, codigo: string): Uint8Array {
  const cdr = codificador.encode(`<ApplicationResponse><ResponseCode>${codigo}</ResponseCode></ApplicationResponse>`);
  return comprimir(`${PREFIJO_CDR}${nombre}`, cdr);
}

function xmlFicticio(documento: DocumentoElectronico): Uint8Array {
  return codificador.encode(`<Invoice simulado="${nombreArchivoSunat(documento)}"/>`);
}

function aceptado(documento: DocumentoElectronico, observaciones: string[]): RespuestaPse {
  return {
    resultado: observaciones.length > 0 ? 'ACEPTADO_CON_OBSERVACIONES' : 'ACEPTADO',
    codigo: CODIGO_ACEPTADO,
    descripcion: `La Boleta numero ${documento.serie}-${documento.numero}, ha sido aceptada`,
    observaciones,
    hash: hashFicticio(documento),
    xmlFirmado: xmlFicticio(documento),
    cdr: cdrFicticio(nombreArchivoSunat(documento), CODIGO_ACEPTADO),
  };
}

/** Como el adaptador SUNAT: el `1033` llega con el XML que se firmó y envió. */
function yaRegistrado(documento: DocumentoElectronico): RespuestaPse {
  return {
    resultado: 'YA_REGISTRADO',
    codigo: CODIGO_YA_REGISTRADO_SIMULADO,
    descripcion: DESCRIPCION_YA_REGISTRADO,
    observaciones: [],
    hash: hashFicticio(documento),
    xmlFirmado: xmlFicticio(documento),
  };
}

function errorSimulado(): RespuestaEnvioAsincrono {
  return { resultado: 'ERROR_TECNICO', ticket: null, codigo: CODIGO_ERROR_SIMULADO, descripcion: DESCRIPCION_ERROR };
}

function credencialSimulada(): RespuestaEnvioAsincrono {
  return { resultado: 'CREDENCIAL_INVALIDA', ticket: null, codigo: CODIGO_CREDENCIAL_SIMULADA, descripcion: DESCRIPCION_CREDENCIAL };
}

function firmaFicticia({ comprobanteId, documento }: ComprobantePorFirmar): FirmaComprobante {
  return { comprobanteId, hash: hashFicticio(documento), xmlFirmado: xmlFicticio(documento) };
}

/** Spec 55: el ticket lleva el nombre del archivo, así la consulta arma el CDR con el mismo nombre. */
function ticketSimulado(credenciales: CredencialesPse, documento: DocumentoResumen | DocumentoBaja, firmas: FirmaComprobante[]): RespuestaEnvioAsincrono {
  if (credenciales.token === TOKEN_SIMULAR_ERROR) return errorSimulado();
  if (credenciales.token === TOKEN_SIMULAR_CREDENCIAL) return credencialSimulada();
  const nombre = nombreArchivoEnvioAsincrono(documento);
  return {
    resultado: 'TICKET',
    ticket: `${PREFIJO_TICKET_SIMULADO}${nombre}`,
    codigo: null,
    descripcion: null,
    xmlFirmado: codificador.encode(`<SummaryDocuments simulado="${nombre}"/>`),
    firmas,
  };
}

/** Sin red y determinista según el token: para dev y CI (`FE_SIMULADO_PERMITIDO=true`). */
export class PseSimulador implements PseOsePort {
  async enviarComprobante(credenciales: CredencialesPse, documento: DocumentoElectronico): Promise<RespuestaPse> {
    switch (credenciales.token) {
      case TOKEN_SIMULAR_RECHAZO:
        return { resultado: 'RECHAZADO', codigo: CODIGO_RECHAZO_SIMULADO, descripcion: DESCRIPCION_RECHAZO, observaciones: [] };
      case TOKEN_SIMULAR_ERROR:
        return { resultado: 'ERROR_TECNICO', codigo: CODIGO_ERROR_SIMULADO, descripcion: DESCRIPCION_ERROR, observaciones: [] };
      case TOKEN_SIMULAR_CREDENCIAL:
        return { resultado: 'CREDENCIAL_INVALIDA', codigo: CODIGO_CREDENCIAL_SIMULADA, descripcion: DESCRIPCION_CREDENCIAL, observaciones: [] };
      case TOKEN_SIMULAR_OBSERVACION:
        return aceptado(documento, [OBSERVACION_SIMULADA]);
      case TOKEN_SIMULAR_YA_REGISTRADO:
      case TOKEN_SIMULAR_NO_EXISTE:
        return yaRegistrado(documento);
      default:
        return aceptado(documento, []);
    }
  }

  /** Con cualquier token salvo TOKEN_SIMULAR_NO_EXISTE, el comprobante existe y está aceptado, con un CDR ficticio. */
  async consultarCdr(credenciales: CredencialesPse, consulta: ConsultaCdr): Promise<RespuestaPse> {
    if (credenciales.token === TOKEN_SIMULAR_NO_EXISTE) {
      return { resultado: 'NO_EXISTE', codigo: CODIGO_NO_EXISTE_SIMULADO, descripcion: DESCRIPCION_NO_EXISTE, observaciones: [] };
    }
    return { resultado: 'ACEPTADO', codigo: CODIGO_ACEPTADO, descripcion: null, observaciones: [], cdr: cdrFicticio(nombreArchivoCpe(consulta), CODIGO_ACEPTADO) };
  }

  /** Spec 55: TICKET salvo con TOKEN_SIMULAR_ERROR o TOKEN_SIMULAR_CREDENCIAL; firma ficticia de cada comprobante. */
  async enviarResumen(credenciales: CredencialesPse, resumen: DocumentoResumen): Promise<RespuestaEnvioAsincrono> {
    return ticketSimulado(credenciales, resumen, resumen.porFirmar.map(firmaFicticia));
  }

  async enviarBaja(credenciales: CredencialesPse, baja: DocumentoBaja): Promise<RespuestaEnvioAsincrono> {
    return ticketSimulado(credenciales, baja, []);
  }

  /** Spec 55: ACEPTADO con un CDR ficticio; RECHAZADO con TOKEN_SIMULAR_RECHAZO; EN_PROCESO con TOKEN_SIMULAR_EN_PROCESO. */
  async consultarTicket(credenciales: CredencialesPse, { ticket }: ConsultaTicket): Promise<RespuestaPse> {
    const nombre = ticket.slice(PREFIJO_TICKET_SIMULADO.length);
    switch (credenciales.token) {
      case TOKEN_SIMULAR_EN_PROCESO:
        return { resultado: 'EN_PROCESO', codigo: CODIGO_EN_PROCESO_SIMULADO, descripcion: null, observaciones: [] };
      case TOKEN_SIMULAR_RECHAZO:
        return {
          resultado: 'RECHAZADO',
          codigo: CODIGO_RECHAZO_RESUMEN_SIMULADO,
          descripcion: DESCRIPCION_RECHAZO,
          observaciones: [],
          cdr: cdrFicticio(nombre, CODIGO_RECHAZO_RESUMEN_SIMULADO),
        };
      case TOKEN_SIMULAR_OBSERVACION:
        return { resultado: 'ACEPTADO_CON_OBSERVACIONES', codigo: CODIGO_ACEPTADO, descripcion: null, observaciones: [OBSERVACION_SIMULADA], cdr: cdrFicticio(nombre, CODIGO_ACEPTADO) };
      default:
        return { resultado: 'ACEPTADO', codigo: CODIGO_ACEPTADO, descripcion: `El resumen ${nombre} ha sido aceptado`, observaciones: [], cdr: cdrFicticio(nombre, CODIGO_ACEPTADO) };
    }
  }
}
