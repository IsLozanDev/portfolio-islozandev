import type { ProveedoresFe } from '../../../application/ports/proveedores-fe.js';
import type { ConsultaCdr, CredencialesPse, PseOsePort } from '../../../application/ports/pse-ose.port.js';
import { formatearNumero } from '../../../domain/comprobante/tipo-comprobante.js';
import type { DocumentoElectronico } from '../../../domain/documento-electronico.js';
import { UrlProveedorNoPermitidaError } from '../../../domain/errores.js';
import { PROVEEDORES_CON_ADAPTADOR } from '../../../domain/proveedores-fe.js';
import { fueAceptado, type RespuestaPse } from '../../../domain/respuesta-pse.js';
import { exigirUrlPermitida, urlSegunAmbiente } from '../../../domain/url-proveedor.js';
import { usuarioWsSecurity } from '../../../domain/usuario-sol.js';
import { generarXmlFirmado, type DocumentoFirmado } from '../../sunat/generar-xml-firmado.js';
import type { CircuitBreaker } from '../circuit-breaker.js';
import { resultadoDeConsulta } from './codigos-consulta-sunat.js';
import { resultadoDeCodigo } from './codigos-sunat.js';
import { leerCdr, zipDeLaRespuesta } from './lectura-cdr.js';
import { leerFault, type FaultLeido } from './lectura-fault.js';
import { armarSobreGetStatusCdr, leerEstadoCdr } from './sobre-get-status-cdr.js';
import { armarSobreSendBill } from './sobre-send-bill.js';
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

  private async llamarSoap(url: string, accion: string, sobre: string, interpretarRespuesta: typeof interpretar): Promise<RespuestaPse> {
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
      return errorDeRed(error);
    }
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
