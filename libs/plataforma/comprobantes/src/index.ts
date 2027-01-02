// TR-FE: emisor electrónico por empresa con sus secretos en la bóveda y aviso de vencimiento del certificado (spec 49),
// prueba en beta con el PSE y paso a producción (spec 50), emisión de boleta y factura (spec 51) y su envío a SUNAT
// con el CDR en ARC (spec 52), notas de crédito y de débito (spec 54) y resumen diario y baja (spec 55). Solo este
// archivo es público.
export {
  COMPROBANTE_PORT,
  type AdquirenteComando,
  type AdvertenciaEmitida,
  type BajaSolicitada,
  type ComprobanteEmitido,
  type ComprobantePort,
  type CuotaComando,
  type EmitirComprobanteComando,
  type EmitirNotaComando,
  type LineaComando,
  type SolicitarBajaComando,
  type TotalesEmitidos,
} from './application/ports/comprobante.port.js';
export { CONTEO_COMPROBANTES_PORT, type AdquirenteBuscado, type ConteoComprobantesPort } from './application/ports/conteo-comprobantes.port.js';
export type { EstadoComprobante, FormaPago, ModoEnvio, Moneda, TipoComprobante, TipoEmision } from './domain/comprobante/tipo-comprobante.js';
export type {
  BajaRechazadaEvento,
  BajaSolicitadaEvento,
  ResumenRespondidoEvento,
  ComprobanteAceptadoEvento,
  ComprobanteEmitidoEvento,
  ComprobanteRechazadoEvento,
  EnvioPorVencerEvento,
  NotaEmitidaEvento,
} from './domain/eventos-fe.js';
export {
  ComprobantesModule,
  type ComprobantesEnviosOpciones,
  type ComprobantesOpciones,
  type ComprobantesPruebasOpciones,
  type ComprobantesWorkerOpciones,
} from './comprobantes.module.js';
export { AvisarCertificadosPorVencer, type ResultadoAvisos } from './application/avisar-certificados-por-vencer.js';
export { EjecutarPruebaEmisor, ErrorTecnicoPseError } from './application/ejecutar-prueba-emisor.js';
export type { IntentoPrueba, TrabajoPruebaFe } from './application/ports/cola-pruebas-fe.js';
export { INTENTOS_PRUEBA_FE, NOMBRE_COLA_PRUEBAS_FE } from './infrastructure/bullmq/cola-pruebas.js';
export { EnviarComprobante } from './application/enviar-comprobante.js';
export { BarrerReintentosEnvio, type ResultadoBarridoReintentos } from './application/barrer-reintentos-envio.js';
export { RecuperarCdrFaltante, type ResultadoRecuperacionCdr } from './application/recuperar-cdr-faltante.js';
export { BarrerResumenes, type ResultadoBarridoResumenes } from './application/barrer-resumenes.js';
export { ConsultarTicket } from './application/consultar-ticket.js';
export { EnviarDocumentoAsincrono } from './application/enviar-documento-asincrono.js';
export type { ClaseEnvioAsincrono, TrabajoResumenFe } from './application/ports/cola-resumenes-fe.js';
export { NOMBRE_COLA_RESUMENES_FE, TRABAJOS_RESUMENES_FE } from './infrastructure/bullmq/cola-resumenes.js';
export { GAUGES_REINTENTOS, registrarMetricasReintentos } from './infrastructure/metricas-reintentos.js';
export { ReintentosEntreTenantsSql } from './infrastructure/typeorm/reintentos-entre-tenants.sql.js';
export type { IntentoTrabajoEnvio, TrabajoEnvioFe } from './application/ports/cola-envios-fe.js';
export { INTENTOS_ENVIO_FE, NOMBRE_COLA_ENVIOS_FE } from './infrastructure/bullmq/cola-envios.js';
export { camposEntornoFe, type EntornoFe } from './interface/entorno-fe.js';
export { BYTES_MAXIMOS_CERTIFICADO } from './application/cargar-certificado.js';
export { RevisarCertificado, type CertificadoRevisado } from './application/revisar-certificado.js';
export { LectorCertificadoForge } from './infrastructure/forge/lector-certificado.forge.js';
export { ENTIDADES_FE } from './infrastructure/typeorm/entidades.js';
export { DECLARACIONES_FE, registrarEsquemasFe } from './infrastructure/event-schemas.js';
export {
  EVENTOS_FE,
  type CambioEstadoEmisor,
  type CertificadoPorVencer,
  type EmisorConfigurado,
  type PruebaSolicitada,
} from './domain/eventos-fe.js';
export {
  PARAMETRO_DIAS_AVISO_CERTIFICADO,
  PARAMETRO_PLAZO_BAJA_DIAS,
  PARAMETRO_RESUMEN_HORA,
  PARAMETRO_UMBRAL_BOLETA,
  PERMISOS_FE,
} from './domain/permisos-fe.js';
export { ESTADOS_EMISOR, ESTADOS_PRUEBA, type EstadoEmisor, type EstadoPrueba } from './domain/estado-emisor.js';
export { REGIMENES_IGV, type RegimenIgv } from './domain/regimen-igv.js';
export {
  ActorRequeridoFeError,
  BajaEnCursoError,
  ComprobanteConNotasError,
  ComprobanteNoAceptadoParaBajaError,
  MotivoBajaInvalidoError,
  PlazoBajaVencidoError,
  ArchivoCertificadoInvalidoError,
  BoletaRequiereAdquirenteError,
  CertificadoNoAceptadoError,
  CodigoSunatInvalidoError,
  ComprobanteNoAceptadoError,
  ComprobanteNoEncontradoError,
  CuotasInvalidasError,
  DatosComprobanteInvalidosError,
  EmisionConcurrenteError,
  EmisorNoHabilitadoError,
  FacturaRequiereRucError,
  IdempotenciaConflictoError,
  MonedaDistintaError,
  MontoSuperaSaldoError,
  NotaSobreNotaError,
  NotaTotalConNotasPreviasError,
  OrigenNoAceptadoError,
  SerieNotaNoConfiguradaError,
  TipoNotaNoSoportadoError,
  SerieAmbiguaError,
  SerieNoCorrespondeError,
  SucursalNoEncontradaError,
  TasaIgvNoVigenteError,
  TotalNoCoincideError,
  CertificadoNoVigenteError,
  CertificadoOtroRucError,
  CertificadoSinRucError,
  CertificadoVencidoError,
  ClaveCertificadoIncorrectaError,
  DatosEmisorInvalidosError,
  EmisorConComprobantesError,
  EmisorEnProduccionError,
  EmisorNoEncontradoError,
  EmpresaInactivaError,
  EmpresaNoEncontradaError,
  EstadoEmisorInvalidoError,
  ProduccionNoPermitidaError,
  ProveedorFeInvalidoError,
  ProveedorSimuladoEnProduccionError,
  PruebaBetaRequeridaError,
  PruebaEnCursoError,
  UrlProveedorNoPermitidaError,
  UsuarioSolInvalidoError,
  VersionObsoletaEmisorError,
} from './domain/errores.js';
