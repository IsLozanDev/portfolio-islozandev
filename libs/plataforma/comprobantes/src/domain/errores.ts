import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from '@vitrina/plataforma/kernel';

// Ningún mensaje lleva la clave del proveedor, la clave del certificado ni bytes del .pfx: los mensajes
// llegan a logs y respuestas (TR-RNF-026).

export class EmisorNoEncontradoError extends NotFoundError {
  override readonly code = 'EMISOR_NO_ENCONTRADO';

  constructor() {
    super('La empresa no tiene emisor electrónico configurado');
  }
}

/** También si la empresa es de otro tenant: la RLS no la deja ver (404, no 403). */
export class EmpresaNoEncontradaError extends NotFoundError {
  override readonly code = 'EMPRESA_NO_ENCONTRADA';

  constructor() {
    super('La empresa no existe');
  }
}

export class EmpresaInactivaError extends ConflictError {
  override readonly code = 'EMPRESA_INACTIVA';

  constructor() {
    super('La empresa está inactiva');
  }
}

export class ProveedorFeInvalidoError extends ValidationError {
  override readonly code = 'PROVEEDOR_FE_INVALIDO';

  constructor() {
    super('El proveedor no existe o no está vigente en el catálogo PROVEEDOR_FE');
  }
}

export class DatosEmisorInvalidosError extends ValidationError {
  override readonly code = 'DATOS_EMISOR_INVALIDOS';
}

export class VersionObsoletaEmisorError extends ConflictError {
  override readonly code = 'VERSION_OBSOLETA';

  constructor() {
    super('El emisor fue modificado por otra operación; vuelva a cargarlo');
  }
}

export class ClaveCertificadoIncorrectaError extends ValidationError {
  override readonly code = 'CLAVE_CERTIFICADO_INCORRECTA';

  constructor() {
    super('La clave no abre el certificado');
  }
}

/** No es un PKCS#12, no trae un certificado con su llave privada o supera el tamaño máximo. */
export class ArchivoCertificadoInvalidoError extends ValidationError {
  override readonly code = 'ARCHIVO_CERTIFICADO_INVALIDO';

  constructor(mensaje = 'El archivo no es un certificado PKCS#12 (.pfx o .p12) con su llave privada') {
    super(mensaje);
  }
}

export class CertificadoSinRucError extends ValidationError {
  override readonly code = 'CERTIFICADO_SIN_RUC';

  constructor() {
    super('El certificado no indica un RUC en su sujeto');
  }
}

/** El certificado se leyó bien pero no sirve para la empresa: HTTP 422. */
export abstract class CertificadoNoAceptadoError extends ValidationError {}

export class CertificadoOtroRucError extends CertificadoNoAceptadoError {
  override readonly code = 'CERTIFICADO_OTRO_RUC';

  constructor() {
    super('El certificado no corresponde al RUC de la empresa');
  }
}

export class CertificadoVencidoError extends CertificadoNoAceptadoError {
  override readonly code = 'CERTIFICADO_VENCIDO';

  constructor() {
    super('El certificado está vencido');
  }
}

export class CertificadoNoVigenteError extends CertificadoNoAceptadoError {
  override readonly code = 'CERTIFICADO_NO_VIGENTE';

  constructor() {
    super('El certificado todavía no está vigente');
  }
}

/** `creado_por` y `modificado_por` exigen el usuario del token. */
export class ActorRequeridoFeError extends ForbiddenError {
  override readonly code = 'ACTOR_REQUERIDO';

  constructor() {
    super('Configurar el emisor exige un usuario en el contexto');
  }
}

/** En producción se rotan la credencial o el certificado, pero no se cambia de proveedor ni de URL. */
export class EmisorEnProduccionError extends ConflictError {
  override readonly code = 'EMISOR_EN_PRODUCCION';

  constructor() {
    super('El emisor está en producción: no se puede cambiar el proveedor ni su URL');
  }
}

export class EstadoEmisorInvalidoError extends ConflictError {
  override readonly code = 'ESTADO_EMISOR_INVALIDO';

  constructor() {
    super('La prueba en beta exige un emisor CONFIGURADO o VERIFICADO');
  }
}

export class PruebaEnCursoError extends ConflictError {
  override readonly code = 'PRUEBA_EN_CURSO';

  constructor() {
    super('Ya hay una prueba en beta en curso; espere su resultado');
  }
}

export class ProduccionNoPermitidaError extends ConflictError {
  override readonly code = 'PRODUCCION_NO_PERMITIDA';

  constructor() {
    super('Este ambiente no permite pasar emisores a producción');
  }
}

export class ProveedorSimuladoEnProduccionError extends ConflictError {
  override readonly code = 'PROVEEDOR_SIMULADO_EN_PRODUCCION';

  constructor() {
    super('El simulador no puede pasar a producción');
  }
}

/** Los de prueba quedarían mezclados con los reales y la numeración seguiría a la de prueba (SP-20). */
export class EmisorConComprobantesError extends ConflictError {
  override readonly code = 'EMISOR_CON_COMPROBANTES';

  constructor() {
    super('La empresa ya emitió comprobantes de prueba y no puede pasar a producción');
  }
}

export class PruebaBetaRequeridaError extends ConflictError {
  override readonly code = 'PRUEBA_BETA_REQUERIDA';

  constructor() {
    super('Pasar a producción exige una prueba en beta aceptada en las últimas 24 horas');
  }
}

/** Sin el usuario en el mensaje (TR-RNF-026). */
export class UsuarioSolInvalidoError extends ValidationError {
  override readonly code = 'USUARIO_SOL_INVALIDO';

  constructor() {
    super('El usuario secundario SOL debe ser alfanumérico en mayúsculas y sin el RUC delante');
  }
}

/** Sin la URL en el mensaje: puede traer credenciales (TR-RNF-026). */
export class UrlProveedorNoPermitidaError extends ValidationError {
  override readonly code = 'URL_PROVEEDOR_NO_PERMITIDA';

  constructor() {
    super('La URL del proveedor debe ser https, sin credenciales ni otro puerto, y de un dominio permitido para el proveedor');
  }
}

// ---------------------------------------------------------------------
// Emisión de boleta y factura (spec 51). Sin datos del adquirente en los mensajes (TR-RNF-026).
// ---------------------------------------------------------------------

/** Formato o tamaño de un campo de la solicitud: HTTP 400, como la validación del DTO. */
export class DatosComprobanteInvalidosError extends ValidationError {
  override readonly code = 'DATOS_COMPROBANTE_INVALIDOS';
}

/** La solicitud se entendió pero la norma no la admite: HTTP 422. */
export abstract class ComprobanteNoAceptadoError extends ValidationError {}

export class FacturaRequiereRucError extends ComprobanteNoAceptadoError {
  override readonly code = 'FACTURA_REQUIERE_RUC';

  constructor() {
    super('La factura requiere RUC del adquirente');
  }
}

export class BoletaRequiereAdquirenteError extends ComprobanteNoAceptadoError {
  override readonly code = 'BOLETA_REQUIERE_ADQUIRENTE';

  /** `umbral` ya formateado: «S/ 700,00». */
  constructor(umbral: string) {
    super(`Boletas mayores a ${umbral} requieren documento y nombre del adquirente`);
  }
}

export class SerieNoCorrespondeError extends ComprobanteNoAceptadoError {
  override readonly code = 'SERIE_NO_CORRESPONDE';
}

export class SerieAmbiguaError extends ComprobanteNoAceptadoError {
  override readonly code = 'SERIE_AMBIGUA';

  constructor() {
    super('Indique la serie');
  }
}

export class CodigoSunatInvalidoError extends ComprobanteNoAceptadoError {
  override readonly code = 'CODIGO_SUNAT_INVALIDO';

  constructor(
    readonly campo: string,
    codigo: string,
  ) {
    super(`${campo}: el código «${codigo}» no existe, no está vigente o no se admite en el comprobante`);
  }
}

export class CuotasInvalidasError extends ComprobanteNoAceptadoError {
  override readonly code = 'CUOTAS_INVALIDAS';
}

export class TotalNoCoincideError extends ComprobanteNoAceptadoError {
  override readonly code = 'TOTAL_NO_COINCIDE';

  constructor(calculado: string, esperado: string) {
    super(`El total calculado (${calculado}) difiere del esperado (${esperado}) en más de S/ 0,01`);
  }
}

/** El UBL exige el dato y ORG no lo tiene: `campo` dice cuál completar en la empresa o la sucursal. */
export class DatosEmisorIncompletosError extends ComprobanteNoAceptadoError {
  override readonly code = 'DATOS_EMISOR_INCOMPLETOS';

  constructor(readonly campo: string) {
    super(`Falta un dato del emisor que exige el comprobante electrónico: ${campo}`);
  }
}

export class EmisorNoHabilitadoError extends ConflictError {
  override readonly code = 'EMISOR_NO_HABILITADO';

  constructor() {
    super('El emisor no está habilitado para emitir comprobantes en este ambiente');
  }
}

/** Configuración de la plataforma, no del llamador: el catálogo TASA_IGV no tiene tasa vigente para el régimen. */
export class TasaIgvNoVigenteError extends ConflictError {
  override readonly code = 'TASA_IGV_NO_VIGENTE';

  constructor(regimen: string) {
    super(`No hay una tasa de IGV vigente para el régimen ${regimen} en el catálogo TASA_IGV`);
  }
}

export class IdempotenciaConflictoError extends ConflictError {
  override readonly code = 'IDEMPOTENCIA_CONFLICTO';

  constructor() {
    super('La clave de idempotencia ya se usó con otro contenido');
  }
}

/** Otra emisión con la misma clave confirmó primero: reintentar con la misma clave devuelve la existente. */
export class EmisionConcurrenteError extends ConflictError {
  override readonly code = 'EMISION_CONCURRENTE';

  constructor() {
    super('Otra emisión con la misma clave de idempotencia terminó primero; reintente para obtenerla');
  }
}

/** Interno: el worker solo registra una respuesta sobre un comprobante PENDIENTE_ENVIO. No llega a HTTP. */
export class TransicionComprobanteInvalidaError extends ConflictError {
  override readonly code = 'TRANSICION_COMPROBANTE_INVALIDA';

  constructor(estado: string) {
    super(`El comprobante en estado ${estado} no admite una respuesta de envío`);
  }
}

/** Spec 56b: el CDR recuperado solo completa un comprobante en estado final que no lo tiene. */
export class CdrNoCorrespondeError extends ConflictError {
  override readonly code = 'CDR_NO_CORRESPONDE';

  constructor(estado: string) {
    super(`El comprobante en estado ${estado} no admite un CDR recuperado: no es final o ya tiene CDR`);
  }
}

export class ComprobanteNoEncontradoError extends NotFoundError {
  override readonly code = 'COMPROBANTE_NO_ENCONTRADO';

  constructor() {
    super('El comprobante no existe');
  }
}

/** También si es de otro tenant o de otra empresa. */
export class SucursalNoEncontradaError extends NotFoundError {
  override readonly code = 'SUCURSAL_NO_ENCONTRADA';

  constructor() {
    super('La sucursal no existe en la empresa');
  }
}

// ---------------------------------------------------------------------
// Notas de crédito y de débito (spec 54).
// ---------------------------------------------------------------------

/** TR-CA-145: una nota solo modifica un comprobante que SUNAT ya aceptó. */
export class OrigenNoAceptadoError extends ConflictError {
  override readonly code = 'ORIGEN_NO_ACEPTADO';

  constructor() {
    super('Solo se emiten notas sobre comprobantes aceptados');
  }
}

export class NotaSobreNotaError extends ComprobanteNoAceptadoError {
  override readonly code = 'NOTA_SOBRE_NOTA';

  constructor() {
    super('Una nota se emite sobre una factura o una boleta, no sobre otra nota');
  }
}

/** Cat. 09: 08, 10, 11, 12 y 13 (bonificación, otros, exportación, IVAP y cuotas) aún no se emiten. */
export class TipoNotaNoSoportadoError extends ComprobanteNoAceptadoError {
  override readonly code = 'TIPO_NOTA_NO_SOPORTADO';

  constructor(tipoNota: string) {
    super(`El tipo de nota ${tipoNota} no se admite`);
  }
}

/** TR-CA-143. `saldo` ya formateado: «S/ 18,00». */
export class MontoSuperaSaldoError extends ComprobanteNoAceptadoError {
  override readonly code = 'MONTO_SUPERA_SALDO';

  constructor(saldo: string) {
    super(`El monto supera el saldo disponible del comprobante (${saldo})`);
  }
}

/** Anular o devolver todo sobre un saldo ya reducido lo dejaría negativo. */
export class NotaTotalConNotasPreviasError extends ComprobanteNoAceptadoError {
  override readonly code = 'NOTA_TOTAL_CON_NOTAS_PREVIAS';

  constructor() {
    super('El comprobante ya tiene notas de crédito: emita una nota parcial por el saldo');
  }
}

/** TR-RN-017. `nombreNota` es «nota de crédito» o «nota de débito»; `letra`, la de la serie del origen. */
export class SerieNotaNoConfiguradaError extends ComprobanteNoAceptadoError {
  override readonly code = 'SERIE_NOTA_NO_CONFIGURADA';

  constructor(nombreNota: string, letra: string) {
    super(`Configure una serie de ${nombreNota} que empiece con ${letra} en la sucursal`);
  }
}

export class MonedaDistintaError extends ComprobanteNoAceptadoError {
  override readonly code = 'MONEDA_DISTINTA';

  constructor() {
    super('La nota va en la moneda del comprobante que modifica');
  }
}

// ---------------------------------------------------------------------
// Representación impresa (spec 53).
// ---------------------------------------------------------------------

/** Un comprobante rechazado no vale ante SUNAT: no se imprime. */
export class ComprobanteRechazadoError extends ConflictError {
  override readonly code = 'COMPROBANTE_RECHAZADO';

  constructor() {
    super('El comprobante fue rechazado por SUNAT y no tiene representación impresa');
  }
}

/** HTTP 400, como la validación del DTO. */
export class FormatoRepresentacionInvalidoError extends ValidationError {
  override readonly code = 'SOLICITUD_INVALIDA';

  constructor() {
    super('formato: debe ser A4 o TICKET80');
  }
}

// ---------------------------------------------------------------------
// Entrega del comprobante al adquirente (spec 59).
// ---------------------------------------------------------------------

/** Solo se entrega un comprobante aceptado por SUNAT (con o sin observaciones). */
export class ComprobanteNoEntregableError extends ConflictError {
  override readonly code = 'COMPROBANTE_NO_ENTREGABLE';

  constructor(estado: string) {
    super(`El comprobante en estado ${estado} no se entrega: solo los aceptados por SUNAT`);
  }
}

/** HTTP 422: ni el cuerpo ni el comprobante traen a quién mandarlo. El mensaje no lleva el correo (TR-RNF-026). */
export class EntregaSinDestinatarioError extends ValidationError {
  override readonly code = 'ENTREGA_SIN_DESTINATARIO';

  constructor() {
    super('El comprobante no tiene correo ni persona del adquirente: indique el correo de destino');
  }
}

// ---------------------------------------------------------------------
// Calendario de reintentos de envío (spec 56). Internos: el worker los usa y no llegan a HTTP.
// ---------------------------------------------------------------------

/** RESUELTO es terminal: no registra más fallos ni alertas. */
export class ReintentoResueltoError extends ConflictError {
  override readonly code = 'REINTENTO_RESUELTO';

  constructor() {
    super('El reintento de envío está RESUELTO y no cambia');
  }
}

/** La alerta a 24 h del plazo sale una sola vez (TR-CA-154). */
export class AlertaPlazoNoCorrespondeError extends ConflictError {
  override readonly code = 'ALERTA_PLAZO_NO_CORRESPONDE';

  constructor() {
    super('El reintento ya fue alertado o todavía no está a 24 h del plazo');
  }
}

// ---------------------------------------------------------------------
// Resumen diario y baja (spec 55).
// ---------------------------------------------------------------------

/**
 * TR-RF-058: solo se da de baja un comprobante que SUNAT aceptó. 409. El nombre `ComprobanteNoAceptadoError` del spec
 * ya lo usa la base de los 422 de emisión (spec 51); el código de error sí es el del spec.
 */
export class ComprobanteNoAceptadoParaBajaError extends ConflictError {
  override readonly code = 'COMPROBANTE_NO_ACEPTADO';

  constructor(estado: string) {
    super(`El comprobante en estado ${estado} no se puede dar de baja: solo los aceptados por SUNAT`);
  }
}

/** TR-CA-149: fuera de `plat.fe.plazo_baja_dias` la vía es la nota de crédito tipo 01. */
export class PlazoBajaVencidoError extends ComprobanteNoAceptadoError {
  override readonly code = 'PLAZO_BAJA_VENCIDO';

  constructor() {
    super('El plazo para dar de baja venció. Emita una nota de crédito tipo 01');
  }
}

/** TR-RN-022: un comprobante con notas vivas (en cualquier estado salvo RECHAZADO) no se da de baja. */
export class ComprobanteConNotasError extends ComprobanteNoAceptadoError {
  override readonly code = 'COMPROBANTE_CON_NOTAS';

  constructor() {
    super('El comprobante tiene notas de crédito o de débito: no se puede dar de baja');
  }
}

export class BajaEnCursoError extends ConflictError {
  override readonly code = 'BAJA_EN_CURSO';

  constructor() {
    super('El comprobante ya tiene una solicitud de baja en curso');
  }
}

export class MotivoBajaInvalidoError extends ComprobanteNoAceptadoError {
  override readonly code = 'MOTIVO_BAJA_INVALIDO';

  constructor(minimo: number, maximo: number) {
    super(`motivo: debe tener entre ${minimo} y ${maximo} caracteres`);
  }
}

/** Interno: `anular` solo sale de un estado aceptado. No llega a HTTP: la baja lo valida antes. */
export class AnulacionInvalidaError extends ConflictError {
  override readonly code = 'ANULACION_INVALIDA';

  constructor(estado: string) {
    super(`El comprobante en estado ${estado} no se puede anular`);
  }
}

/** Interno: el worker solo avanza un resumen o una baja por su ciclo (PENDIENTE → ENVIADO → final). */
export class TransicionEnvioAsincronoInvalidaError extends ConflictError {
  override readonly code = 'TRANSICION_ENVIO_ASINCRONO_INVALIDA';

  constructor(identificador: string, estado: string) {
    super(`${identificador} en estado ${estado} no admite ese cambio`);
  }
}

/** Interno: una solicitud de baja final no cambia. */
export class TransicionSolicitudBajaInvalidaError extends ConflictError {
  override readonly code = 'TRANSICION_SOLICITUD_BAJA_INVALIDA';

  constructor(estado: string) {
    super(`La solicitud de baja en estado ${estado} no admite ese cambio`);
  }
}

/** Interno: la firma del resumen solo se anota en un comprobante del resumen que espera envío. */
export class FirmaResumenNoCorrespondeError extends ConflictError {
  override readonly code = 'FIRMA_RESUMEN_NO_CORRESPONDE';

  constructor(estado: string) {
    super(`El comprobante en estado ${estado} no admite la firma del resumen`);
  }
}

// ---------------------------------------------------------------------
// Monitor de comprobantes (spec 57, TR-RF-063). Sin datos del adquirente en los mensajes (TR-RNF-026).
// ---------------------------------------------------------------------

/** HTTP 422: sin fechas, en desorden o de más de 92 días (TR-RNF-002). */
export class RangoMonitorInvalidoError extends ComprobanteNoAceptadoError {
  override readonly code = 'RANGO_INVALIDO';

  constructor(maximoDias: number) {
    super(`El rango debe tener fecha_desde y fecha_hasta, en orden, de hasta ${maximoDias} días`);
  }
}

/** HTTP 400, como la validación del DTO: un tipo o un estado que no existen. */
export class FiltroMonitorInvalidoError extends ValidationError {
  override readonly code = 'SOLICITUD_INVALIDA';

  constructor(campo: string) {
    super(`El filtro ${campo} no es válido`);
  }
}

/** TR-CA-160: lo rechazado no se corrige reenviando el mismo XML. */
export class ComprobanteRechazadoNoReenviableError extends ComprobanteNoAceptadoError {
  override readonly code = 'COMPROBANTE_RECHAZADO_NO_REENVIABLE';

  constructor() {
    super('Un comprobante rechazado no se reenvía; emita uno nuevo corregido');
  }
}

/** Solo se reenvía un PENDIENTE_ENVIO individual: los del resumen diario los envía el spec 55. */
export class ComprobanteNoReenviableError extends ComprobanteNoAceptadoError {
  override readonly code = 'COMPROBANTE_NO_REENVIABLE';

  constructor(estado: string, modoEnvio: string) {
    super(`El comprobante en estado ${estado} y modo ${modoEnvio} no se reenvía: solo los PENDIENTE_ENVIO de envío individual`);
  }
}

/** El comprobante no tiene ese archivo: el XML no se guardó o el CDR aún no se recuperó. */
export class ArchivoCpeNoDisponibleError extends NotFoundError {
  override readonly code = 'ARCHIVO_CPE_NO_DISPONIBLE';

  constructor(archivo: string) {
    super(`El comprobante no tiene ${archivo} disponible`);
  }
}

// ---------------------------------------------------------------------
// Tipo de cambio y registro de ventas (spec 119, TR-RF-064).
// ---------------------------------------------------------------------

/** HTTP 422: en USD falta, en PEN sobra, o no es mayor que cero. */
export class TipoCambioInvalidoError extends ComprobanteNoAceptadoError {
  override readonly code = 'TIPO_CAMBIO_INVALIDO';
}

/** HTTP 422 (SP-16): se pidió una leyenda de la Amazonía y ninguna línea es exonerada. */
export class LeyendaNoCorrespondeError extends ComprobanteNoAceptadoError {
  override readonly code = 'LEYENDA_NO_CORRESPONDE';

  constructor() {
    super('leyendas: las leyendas 2001 y 2002 exigen al menos una línea exonerada');
  }
}

/** HTTP 422, como el rango del monitor: el periodo no es `AAAA-MM` o ese mes no existe. */
export class PeriodoInvalidoError extends ComprobanteNoAceptadoError {
  override readonly code = 'PERIODO_INVALIDO';

  constructor() {
    super('El periodo debe tener la forma AAAA-MM');
  }
}
