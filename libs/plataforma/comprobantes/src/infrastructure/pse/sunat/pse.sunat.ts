import type { ProveedoresFe } from '../../../application/ports/proveedores-fe.js';
import type {
  ComprobantePorFirmar,
  ConsultaCdr,
  ConsultaTicket,
  CredencialesPse,
  DocumentoBaja,
  DocumentoResumen,
  PseOsePort,
} from '../../../application/ports/pse-ose.port.js';
import { formatearNumero } from '../../../domain/comprobante/tipo-comprobante.js';
import type { DocumentoElectronico } from '../../../domain/documento-electronico.js';
import { UrlProveedorNoPermitidaError } from '../../../domain/errores.js';
import { PROVEEDORES_CON_ADAPTADOR } from '../../../domain/proveedores-fe.js';
import {
  fueAceptado,
  type FirmaComprobante,
  type RespuestaEnvioAsincrono,
  type RespuestaPse,
  type ResultadoEnvioAsincrono,
} from '../../../domain/respuesta-pse.js';
import { exigirUrlPermitida, urlSegunAmbiente } from '../../../domain/url-proveedor.js';
import { usuarioWsSecurity } from '../../../domain/usuario-sol.js';
import {
  generarBajaFirmada,
  generarResumenFirmado,
  generarXmlFirmado,
  type CertificadoDeFirma,
  type DocumentoFirmado,
} from '../../sunat/generar-xml-firmado.js';
import type { CircuitBreaker } from '../circuit-breaker.js';
import { resultadoDeConsulta } from './codigos-consulta-sunat.js';
import { resultadoDeCodigo } from './codigos-sunat.js';
import { leerCdr, zipDeLaRespuesta } from './lectura-cdr.js';
import { leerFault, type FaultLeido } from './lectura-fault.js';
import { armarSobreGetStatusCdr, leerEstadoCdr } from './sobre-get-status-cdr.js';
import { armarSobreSendBill } from './sobre-send-bill.js';
import { armarSobreGetStatus, ESTADOS_TICKET_SUNAT, leerEstadoTicket } from './sobre-get-status.js';
import { armarSobreSendSummary, leerTicket } from './sobre-send-summary.js';
import type { CredencialesSol } from './sobre-sol.js';
import { CdrIlegibleError, comprimir, descomprimirCdr } from './zip-sunat.js';

export const TIMEOUT_SUNAT_MS = 15_000;
const DEMASIADAS_SOLICITUDES = 429;
const PRIMER_ERROR_DE_SERVIDOR = 500;
const CONTENIDO_SOAP = 'text/xml; charset=utf-8';
/** `soapAction` de la operación en el WSDL del billService. */
const SOAP_ACTION_SEND_BILL = 'urn:sendBill';
/** `soapAction` de la operación en el WSDL del billConsultService (spec 56b). */
const SOAP_ACTION_GET_STATUS_CDR = 'urn:getStatusCdr';
/** Spec 55: resumen diario y comunicación de baja, en el mismo billService. */
const SOAP_ACTION_SEND_SUMMARY = 'urn:sendSummary';
const SOAP_ACTION_GET_STATUS = 'urn:getStatus';
/** billConsultService solo existe en producción. */
const AMBIENTE_CON_CONSULTA = 'PRODUCCION';

/** Códigos propios del adaptador cuando SUNAT no dio uno; ninguno lleva la URL, el usuario ni la clave. */
export const CODIGOS_ADAPTADOR_SUNAT = {
  urlNoPermitida: 'URL_NO_PERMITIDA',
  sinUsuario: 'SIN_USUARIO_SOL',
  sinCertificado: 'SIN_CERTIFICADO',
  firmaFallida: 'FIRMA_FALLIDA',
  circuitoAbierto: 'CIRCUITO_ABIERTO',
  tiempoAgotado: 'TIEMPO_AGOTADO',
  red: 'RED',
  respuestaInvalida: 'RESPUESTA_INVALIDA',
  /** Spec 56b: el emisor no está en producción y la consulta del CDR no existe en beta. */
  consultaSoloProduccion: 'CONSULTA_SOLO_PROD',
} as const;

/** Lo único que usa de `fetch`; las pruebas lo doblan con respuestas grabadas. */
export type BuscarSoap = (url: string, opciones: RequestInit) => Promise<Pick<Response, 'status' | 'text'>>;
type Registrar = (mensaje: string, datos: Record<string, unknown>) => void;

type Preparacion = { url: string; usuario: string; certificado: NonNullable<CredencialesPse['certificado']> } | { rechazo: RespuestaPse };

function respuestaSinSunat(resultado: RespuestaPse['resultado'], codigo: string): RespuestaPse {
  return { resultado, codigo, descripcion: null, observaciones: [] };
}

function esFallaDelServidor(estado: number): boolean {
  return estado === DEMASIADAS_SOLICITUDES || estado >= PRIMER_ERROR_DE_SERVIDOR;
}

function esTiempoAgotado(error: unknown): boolean {
  return error instanceof DOMException && (error.name === 'TimeoutError' || error.name === 'AbortError');
}

/** Un fault nunca es aceptación: un código de observación en un fault se trata como técnico. */
function respuestaDesdeFault({ codigo, descripcion }: FaultLeido): RespuestaPse {
  const resultado = codigo === null ? 'ERROR_TECNICO' : resultadoDeCodigo(codigo, false);
  return { resultado: fueAceptado(resultado) ? 'ERROR_TECNICO' : resultado, codigo, descripcion, observaciones: [] };
}

function respuestaDesdeCdr(zip: Uint8Array): RespuestaPse {
  const { codigo, descripcion, notas } = leerCdr(descomprimirCdr(zip));
  return { resultado: resultadoDeCodigo(codigo, notas.length > 0), codigo, descripcion, observaciones: notas, cdr: zip };
}

/** Un CDR ilegible es una respuesta inválida: técnica, se reintenta. */
function respuestaDesdeCdrLegible(zip: Uint8Array): RespuestaPse {
  try {
    return respuestaDesdeCdr(zip);
  } catch (error) {
    if (!(error instanceof CdrIlegibleError)) throw error;
    return respuestaSinSunat('ERROR_TECNICO', CODIGOS_ADAPTADOR_SUNAT.respuestaInvalida);
  }
}

/** SOAP 1.1 devuelve los faults con HTTP 500: se lee el fault antes de mirar el estado. */
function interpretar(estado: number, cuerpo: string): RespuestaPse {
  const fault = leerFault(cuerpo);
  if (fault) return respuestaDesdeFault(fault);
  if (esFallaDelServidor(estado)) return respuestaSinSunat('ERROR_TECNICO', `HTTP_${estado}`);
  const zip = zipDeLaRespuesta(cuerpo);
  if (zip === null) return respuestaSinSunat('ERROR_TECNICO', CODIGOS_ADAPTADOR_SUNAT.respuestaInvalida);
  return respuestaDesdeCdrLegible(zip);
}

/** En la consulta todo fault es técnico. Con el CDR en `content` manda el CDR; sin él, el `statusCode`. */
function interpretarConsulta(estado: number, cuerpo: string): RespuestaPse {
  const fault = leerFault(cuerpo);
  if (fault) return { resultado: 'ERROR_TECNICO', codigo: fault.codigo, descripcion: fault.descripcion, observaciones: [] };
  if (esFallaDelServidor(estado)) return respuestaSinSunat('ERROR_TECNICO', `HTTP_${estado}`);
  const leido = leerEstadoCdr(cuerpo);
  if (leido === null) return respuestaSinSunat('ERROR_TECNICO', CODIGOS_ADAPTADOR_SUNAT.respuestaInvalida);
  if (leido.cdr !== null) return respuestaDesdeCdrLegible(leido.cdr);
  return { resultado: resultadoDeConsulta(leido.codigo), codigo: leido.codigo, descripcion: leido.descripcion, observaciones: [] };
}

function errorDeRed(error: unknown): RespuestaPse {
  return respuestaSinSunat('ERROR_TECNICO', esTiempoAgotado(error) ? CODIGOS_ADAPTADOR_SUNAT.tiempoAgotado : CODIGOS_ADAPTADOR_SUNAT.red);
}

/** Spec 55: lo que `sendSummary` respondió sin ticket, en los resultados del envío asíncrono. */
function resultadoAsincronoDe(resultado: RespuestaPse['resultado']): ResultadoEnvioAsincrono {
  if (resultado === 'RECHAZADO' || resultado === 'CREDENCIAL_INVALIDA') return resultado;
  return 'ERROR_TECNICO';
}

function sinTicket({ resultado, codigo, descripcion }: RespuestaPse): RespuestaEnvioAsincrono {
  return { resultado: resultadoAsincronoDe(resultado), ticket: null, codigo, descripcion };
}

/** Spec 55: un fault de `sendSummary` es un rechazo, una credencial inválida o técnico; sin fault, el ticket. */
function interpretarEnvioAsincrono(estado: number, cuerpo: string): RespuestaPse & { ticket: string | null } {
  const fault = leerFault(cuerpo);
  if (fault) return { ...respuestaDesdeFault(fault), ticket: null };
  if (esFallaDelServidor(estado)) return { ...respuestaSinSunat('ERROR_TECNICO', `HTTP_${estado}`), ticket: null };
  const ticket = leerTicket(cuerpo);
  if (ticket === null) return { ...respuestaSinSunat('ERROR_TECNICO', CODIGOS_ADAPTADOR_SUNAT.respuestaInvalida), ticket: null };
  return { resultado: 'EN_PROCESO', codigo: null, descripcion: null, observaciones: [], ticket };
}

/** Spec 55: `getStatus`. 98 sigue en proceso; 0 y 99 traen el CDR, que decide; todo fault es técnico. */
function interpretarTicket(estado: number, cuerpo: string): RespuestaPse {
  const fault = leerFault(cuerpo);
  if (fault) return { resultado: 'ERROR_TECNICO', codigo: fault.codigo, descripcion: fault.descripcion, observaciones: [] };
  if (esFallaDelServidor(estado)) return respuestaSinSunat('ERROR_TECNICO', `HTTP_${estado}`);
  const leido = leerEstadoTicket(cuerpo);
  if (leido === null) return respuestaSinSunat('ERROR_TECNICO', CODIGOS_ADAPTADOR_SUNAT.respuestaInvalida);
  if (leido.codigo === ESTADOS_TICKET_SUNAT.enProceso) return { resultado: 'EN_PROCESO', codigo: leido.codigo, descripcion: null, observaciones: [] };
  if (leido.cdr !== null) return respuestaDesdeCdrLegible(leido.cdr);
  if (leido.codigo === ESTADOS_TICKET_SUNAT.conErrores) return { resultado: 'RECHAZADO', codigo: leido.codigo, descripcion: null, observaciones: [] };
  return respuestaSinSunat('ERROR_TECNICO', CODIGOS_ADAPTADOR_SUNAT.respuestaInvalida);
}

/** Spec 55: el XML firmado de cada comprobante ADICIONAR del resumen que aún no lo tenía. */
function firmarComprobantes(porFirmar: readonly ComprobantePorFirmar[], certificado: CertificadoDeFirma): FirmaComprobante[] {
  return porFirmar.map(({ comprobanteId, documento }) => {
    const { xml, hash } = generarXmlFirmado(documento, certificado);
    return { comprobanteId, hash, xmlFirmado: xml };
  });
}

/** null si el catálogo no trae la URL o no está entre los dominios permitidos (anti-SSRF). */
function urlPermitidaONula(url: string | null, dominiosPermitidos: readonly string[]): string | null {
  try {
    return exigirUrlPermitida(url ?? '', dominiosPermitidos);
  } catch (error) {
    if (error instanceof UrlProveedorNoPermitidaError) return null;
    throw error;
  }
}

/**
 * SUNAT directo (SEE-Del Contribuyente): firma con el .pfx del emisor (51b), comprime y envía con `sendBill` al
 * billService del ambiente, con el usuario secundario SOL en WS-Security. Timeout de 15 s y circuit breaker local;
 * sin seguir redirecciones. No registra el sobre, la clave, el .pfx ni el cuerpo de la respuesta.
 */
export class PseSunat implements PseOsePort {
  constructor(
    private readonly proveedores: Pick<ProveedoresFe, 'obtener'>,
    private readonly circuito: CircuitBreaker,
    private readonly informar: Registrar,
    private readonly buscar: BuscarSoap = fetch,
  ) {}

  async enviarComprobante(credenciales: CredencialesPse, documento: DocumentoElectronico): Promise<RespuestaPse> {
    const respuesta = await this.firmarYEnviar(credenciales, documento);
    const { emisor, tipo, serie, numero } = documento;
    this.informarRespuesta('Envío a SUNAT', { ruc: emisor.ruc, tipo, serie, numero }, respuesta);
    return respuesta;
  }

  /**
   * Spec 56b: `getStatusCdr` con las mismas credenciales SOL. Un emisor fuera de producción no llama a SUNAT: el
   * servicio no existe en beta. Sin breaker: es otro servicio que el de `sendBill`.
   */
  async consultarCdr(credenciales: CredencialesPse, consulta: ConsultaCdr): Promise<RespuestaPse> {
    const respuesta = await this.consultarSiHayServicio(credenciales, consulta);
    this.informarRespuesta('Consulta del CDR a SUNAT', consulta, respuesta);
    return respuesta;
  }

  /** Spec 55: firma los comprobantes pendientes y el RC, y los manda por `sendSummary`. */
  async enviarResumen(credenciales: CredencialesPse, resumen: DocumentoResumen): Promise<RespuestaEnvioAsincrono> {
    const respuesta = await this.firmarYEnviarAsincrono(credenciales, resumen, (certificado) => ({
      firmado: generarResumenFirmado(resumen, certificado),
      firmas: firmarComprobantes(resumen.porFirmar, certificado),
    }));
    this.informarEnvioAsincrono('Resumen diario a SUNAT', resumen, respuesta);
    return respuesta;
  }

  /** Spec 55: firma el RA y lo manda por `sendSummary`. */
  async enviarBaja(credenciales: CredencialesPse, baja: DocumentoBaja): Promise<RespuestaEnvioAsincrono> {
    const respuesta = await this.firmarYEnviarAsincrono(credenciales, baja, (certificado) => ({ firmado: generarBajaFirmada(baja, certificado), firmas: [] }));
    this.informarEnvioAsincrono('Comunicación de baja a SUNAT', baja, respuesta);
    return respuesta;
  }

  /** Spec 55: `getStatus` en el billService del ambiente, con el breaker del envío. */
  async consultarTicket(credenciales: CredencialesPse, { ruc, ticket }: ConsultaTicket): Promise<RespuestaPse> {
    const preparacion = await this.preparar(credenciales);
    if ('rechazo' in preparacion) return { ...preparacion.rechazo, resultado: 'ERROR_TECNICO' };
    if (!this.circuito.permiteLlamada()) return respuestaSinSunat('ERROR_TECNICO', CODIGOS_ADAPTADOR_SUNAT.circuitoAbierto);
    const sol: CredencialesSol = { usuario: usuarioWsSecurity(ruc, preparacion.usuario), clave: credenciales.token };
    const respuesta = this.registrarSalud(await this.llamarSoap(preparacion.url, SOAP_ACTION_GET_STATUS, armarSobreGetStatus(sol, ticket), interpretarTicket));
    this.informar('Consulta del ticket a SUNAT', { ruc_emisor: ruc, ticket, codigo: respuesta.codigo, resultado: respuesta.resultado });
    return respuesta;
  }

  /** Sin el sobre, la clave ni el cuerpo de la respuesta. */
  private informarRespuesta(mensaje: string, { ruc, tipo, serie, numero }: ConsultaCdr, { codigo, resultado }: RespuestaPse): void {
    this.informar(mensaje, { ruc_emisor: ruc, comprobante: `${tipo}-${formatearNumero(serie, numero)}`, codigo, resultado });
  }

  private async consultarSiHayServicio(credenciales: CredencialesPse, consulta: ConsultaCdr): Promise<RespuestaPse> {
    if (credenciales.ambiente !== AMBIENTE_CON_CONSULTA) {
      return respuestaSinSunat('CONSULTA_NO_DISPONIBLE', CODIGOS_ADAPTADOR_SUNAT.consultaSoloProduccion);
    }
    const proveedor = await this.proveedores.obtener(PROVEEDORES_CON_ADAPTADOR.sunat);
    const url = urlPermitidaONula(proveedor.urlConsultaProduccion, proveedor.dominiosPermitidos);
    if (url === null) return respuestaSinSunat('CONSULTA_NO_DISPONIBLE', CODIGOS_ADAPTADOR_SUNAT.urlNoPermitida);
    if (credenciales.usuario === null) return respuestaSinSunat('CONSULTA_NO_DISPONIBLE', CODIGOS_ADAPTADOR_SUNAT.sinUsuario);
    const sol: CredencialesSol = { usuario: usuarioWsSecurity(consulta.ruc, credenciales.usuario), clave: credenciales.token };
    return this.llamarSoap(url, SOAP_ACTION_GET_STATUS_CDR, armarSobreGetStatusCdr(sol, consulta), interpretarConsulta);
  }

  private async llamarSoap<Respuesta extends RespuestaPse>(
    url: string,
    accion: string,
    sobre: string,
    interpretarRespuesta: (estado: number, cuerpo: string) => Respuesta,
  ): Promise<Respuesta> {
    try {
      const respuesta = await this.buscar(url, {
        method: 'POST',
        headers: { 'Content-Type': CONTENIDO_SOAP, SOAPAction: accion },
        body: sobre,
        signal: AbortSignal.timeout(TIMEOUT_SUNAT_MS),
        redirect: 'error',
      });
      return interpretarRespuesta(respuesta.status, await respuesta.text());
    } catch (error) {
      return errorDeRed(error) as Respuesta;
    }
  }

  /**
   * Spec 55: como `firmarYEnviar`, con `sendSummary`. Una firma fallida (clave o .pfx malos) es CREDENCIAL_INVALIDA y
   * SUNAT no ve nada. Sin el sobre ni la clave en el log.
   */
  private async firmarYEnviarAsincrono(
    credenciales: CredencialesPse,
    { emisor }: DocumentoResumen | DocumentoBaja,
    firmar: (certificado: CertificadoDeFirma) => { firmado: DocumentoFirmado; firmas: FirmaComprobante[] },
  ): Promise<RespuestaEnvioAsincrono> {
    const preparacion = await this.preparar(credenciales);
    if ('rechazo' in preparacion) return sinTicket(preparacion.rechazo);
    let firmados: { firmado: DocumentoFirmado; firmas: FirmaComprobante[] };
    try {
      firmados = firmar(preparacion.certificado);
    } catch {
      return sinTicket(respuestaSinSunat('CREDENCIAL_INVALIDA', CODIGOS_ADAPTADOR_SUNAT.firmaFallida));
    }
    const { firmado, firmas } = firmados;
    if (!this.circuito.permiteLlamada()) return sinTicket(respuestaSinSunat('ERROR_TECNICO', CODIGOS_ADAPTADOR_SUNAT.circuitoAbierto));
    const sobre = armarSobreSendSummary({
      usuario: usuarioWsSecurity(emisor.ruc, preparacion.usuario),
      clave: credenciales.token,
      nombreArchivo: firmado.nombreArchivo,
      zipBase64: Buffer.from(comprimir(firmado.nombreArchivo, firmado.xml)).toString('base64'),
    });
    const respuesta = await this.llamarSoap(preparacion.url, SOAP_ACTION_SEND_SUMMARY, sobre, interpretarEnvioAsincrono);
    this.registrarSalud(respuesta);
    // Un error de red no pasa por el intérprete y llega sin `ticket`.
    const enviado = respuesta.ticket ? { resultado: 'TICKET' as const, ticket: respuesta.ticket, codigo: null, descripcion: null } : sinTicket(respuesta);
    return { ...enviado, xmlFirmado: firmado.xml, firmas };
  }

  private informarEnvioAsincrono(mensaje: string, { emisor, identificador }: DocumentoResumen | DocumentoBaja, respuesta: RespuestaEnvioAsincrono): void {
    this.informar(mensaje, { ruc_emisor: emisor.ruc, identificador, codigo: respuesta.codigo, resultado: respuesta.resultado });
  }

  private async firmarYEnviar(credenciales: CredencialesPse, documento: DocumentoElectronico): Promise<RespuestaPse> {
    const preparacion = await this.preparar(credenciales);
    if ('rechazo' in preparacion) return preparacion.rechazo;
    let firmado: DocumentoFirmado;
    try {
      firmado = generarXmlFirmado(documento, preparacion.certificado);
    } catch {
      // Clave o .pfx malos, o un dato que el UBL no admite: reintentar no lo arregla, y SUNAT no lo vio.
      return respuestaSinSunat('CREDENCIAL_INVALIDA', CODIGOS_ADAPTADOR_SUNAT.firmaFallida);
    }
    const usuario = usuarioWsSecurity(documento.emisor.ruc, preparacion.usuario);
    const respuesta = await this.enviar(preparacion.url, usuario, credenciales.token, firmado);
    return { ...respuesta, xmlFirmado: firmado.xml, hash: firmado.hash };
  }

  /**
   * El catálogo pudo cambiar: la URL se vuelve a resolver y validar en cada envío (anti-SSRF). Sin URL, usuario o
   * certificado no se llama a SUNAT: es configuración del emisor (`CREDENCIAL_INVALIDA`), no un rechazo.
   */
  private async preparar(credenciales: CredencialesPse): Promise<Preparacion> {
    const proveedor = await this.proveedores.obtener(PROVEEDORES_CON_ADAPTADOR.sunat);
    const url = urlPermitidaONula(urlSegunAmbiente(proveedor, credenciales.ambiente), proveedor.dominiosPermitidos);
    if (url === null) return { rechazo: respuestaSinSunat('CREDENCIAL_INVALIDA', CODIGOS_ADAPTADOR_SUNAT.urlNoPermitida) };
    if (credenciales.usuario === null) return { rechazo: respuestaSinSunat('CREDENCIAL_INVALIDA', CODIGOS_ADAPTADOR_SUNAT.sinUsuario) };
    if (!credenciales.certificado) return { rechazo: respuestaSinSunat('CREDENCIAL_INVALIDA', CODIGOS_ADAPTADOR_SUNAT.sinCertificado) };
    return { url, usuario: credenciales.usuario, certificado: credenciales.certificado };
  }

  private async enviar(url: string, usuario: string, clave: string, { xml, nombreArchivo }: DocumentoFirmado): Promise<RespuestaPse> {
    if (!this.circuito.permiteLlamada()) return respuestaSinSunat('ERROR_TECNICO', CODIGOS_ADAPTADOR_SUNAT.circuitoAbierto);
    const sobre = armarSobreSendBill({
      usuario,
      clave,
      nombreArchivo,
      zipBase64: Buffer.from(comprimir(nombreArchivo, xml)).toString('base64'),
    });
    return this.registrarSalud(await this.llamarSoap(url, SOAP_ACTION_SEND_BILL, sobre, interpretar));
  }

  /** Solo las fallas técnicas cuentan para el circuito: un rechazo es una respuesta sana de SUNAT. */
  private registrarSalud(respuesta: RespuestaPse): RespuestaPse {
    if (respuesta.resultado === 'ERROR_TECNICO') this.circuito.registrarFallo();
    else this.circuito.registrarExito();
    return respuesta;
  }
}
