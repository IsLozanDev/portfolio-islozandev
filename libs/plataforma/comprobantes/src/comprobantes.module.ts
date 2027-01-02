import { Logger, Module, type DynamicModule, type ModuleMetadata, type OnModuleDestroy, type Provider } from '@nestjs/common';
import { ARCHIVO_PORT, ARCHIVO_SISTEMA_PORT, type ArchivoPort, type ArchivoSistemaPort } from '@vitrina/plataforma/archivos';
import { AUDITORIA, type AuditoriaPort } from '@vitrina/plataforma/auditoria';
import { CATALOGO_PORT, type CatalogoPort } from '@vitrina/plataforma/catalogos';
import { NOTIFICACION_PORT, type NotificacionPort } from '@vitrina/plataforma/notificaciones';
import type { Clock, EventPublisher, IdGenerator, TenantContext } from '@vitrina/plataforma/kernel';
import {
  CLOCK,
  EVENT_PUBLISHER,
  ID_GENERATOR,
  REPORTADOR_ERRORES,
  REPORTADOR_SIN_ENVIO,
  TENANT_CONTEXT,
  TypeOrmUnitOfWork,
  type ReportadorErrores,
} from '@vitrina/plataforma/kernel-infra';
import { CORRELATIVO_PORT, SERIES_ACTIVAS_PORT, type CorrelativoPort, type SeriesActivasPort } from '@vitrina/plataforma/correlativos';
import { ConsultarEmpresa, ConsultarSucursal, ListarEmpresas, ListarSucursales, PADRON_RUC, type PadronRucPort } from '@vitrina/plataforma/org';
import { PARAMETRO_PORT, type ParametroPort } from '@vitrina/plataforma/parametros';
import { BOVEDA_SECRETOS, type BovedaSecretos } from '@vitrina/plataforma/secretos';
import { ALCANCE_ACTOR, crearClienteRedis, type AlcanceActor } from '@vitrina/plataforma/seguridad';
import type { Redis } from 'ioredis';
import { AvisarCertificadosPorVencer } from './application/avisar-certificados-por-vencer.js';
import { CargarCertificado } from './application/cargar-certificado.js';
import { ConfigurarEmisor } from './application/configurar-emisor.js';
import { ConsultarComprobante } from './application/consultar-comprobante.js';
import { ConsultarEmisor } from './application/consultar-emisor.js';
import type { DependenciasMonitor } from './application/monitor/alcance-monitor.js';
import { ConsultarComprobanteMonitor } from './application/monitor/consultar-comprobante-monitor.js';
import { ContarComprobantesPorEstado } from './application/monitor/contar-comprobantes-por-estado.js';
import { ExportarComprobantes } from './application/monitor/exportar-comprobantes.js';
import { ListarComprobantesMonitor } from './application/monitor/listar-comprobantes-monitor.js';
import { ObtenerUrlArchivoCpe } from './application/monitor/obtener-url-archivo-cpe.js';
import { ReenviarComprobante } from './application/monitor/reenviar-comprobante.js';
import { FABRICA_ESCRITOR_MONITOR, type FabricaEscritorMonitor } from './application/ports/escritor-monitor.js';
import { FABRICA_ESCRITOR_REGISTRO } from './application/ports/escritor-registro-ventas.js';
import { ExportarRegistroVentas } from './application/registro-ventas/exportar-registro-ventas.js';
import { EmitirComprobante } from './application/emitir-comprobante.js';
import { EmitirComprobanteAuditado } from './application/emitir-comprobante-auditado.js';
import { EmitirNota } from './application/emitir-nota.js';
import { COMPROBANTE_PORT, type ComprobantePort } from './application/ports/comprobante.port.js';
import { ContarComprobantesDeAdquirente } from './application/contar-comprobantes-de-adquirente.js';
import { CONTEO_COMPROBANTES_PORT, type ConteoComprobantesPort } from './application/ports/conteo-comprobantes.port.js';
import { ComprobantesDeAdquirenteTypeOrm } from './infrastructure/typeorm/comprobantes-de-adquirente.typeorm.js';
import type { DependenciasEmisor, ReglasEntornoFe } from './application/dependencias-fe.js';
import { EjecutarPruebaEmisor } from './application/ejecutar-prueba-emisor.js';
import { EncolarEnvioComprobante } from './application/encolar-envio-comprobante.js';
import { EncolarPruebaEmisor } from './application/encolar-prueba-emisor.js';
import { EntregarComprobante } from './application/entregar-comprobante.js';
import { EnviarComprobante } from './application/enviar-comprobante.js';
import { HabilitarProduccion } from './application/habilitar-produccion.js';
import { ListarEmisores } from './application/listar-emisores.js';
import type { CircuitoEnvio } from './application/ports/circuito-envio.js';
import type { PseOsePort } from './application/ports/pse-ose.port.js';
import { RecuperarCdrFaltante } from './application/recuperar-cdr-faltante.js';
import { ObtenerRepresentacion } from './application/representacion/obtener-representacion.js';
import { SolicitarPruebaEmisor } from './application/solicitar-prueba-emisor.js';
import { SolicitarBaja } from './application/solicitar-baja.js';
import { BarrerResumenes } from './application/barrer-resumenes.js';
import { ConsultarTicket, type DependenciasConsultarTicket } from './application/consultar-ticket.js';
import { EnviarDocumentoAsincrono, type DependenciasEnvioAsincrono } from './application/enviar-documento-asincrono.js';
import { GenerarResumenesDebidos, type DependenciasGenerarResumenes } from './application/generar-resumenes-debidos.js';
import { abrirColaResumenesFe, EVENTO_ERROR_COLA_RESUMENES_FE, type ColaResumenesFeAbierta } from './infrastructure/bullmq/cola-resumenes.js';
import { HoraResumenParametros } from './infrastructure/parametros/hora-resumen.parametros.js';
import { EmisoresConResumenPendienteSql } from './infrastructure/typeorm/emisores-con-resumen-pendiente.sql.js';
import { ResumenesFeConsumidor } from './interface/resumenes-fe.consumidor.js';
import { PlazoBajaParametros } from './infrastructure/parametros/plazo-baja.parametros.js';
import { RepositorioBajasTypeOrm } from './infrastructure/typeorm/bajas.repositorio.js';
import { RepositorioResumenesTypeOrm } from './infrastructure/typeorm/resumenes.repositorio.js';
import { PROVEEDORES_CON_ADAPTADOR } from './domain/proveedores-fe.js';
import { ArchivosCpeArc, SIN_URL_DESCARGA } from './infrastructure/arc/archivos-cpe.arc.js';
import { ArchivosRepresentacionArc } from './infrastructure/arc/archivos-representacion.arc.js';
import { abrirColaEnviosFe, EVENTO_ERROR_COLA_ENVIOS_FE, type ColaEnviosFeAbierta } from './infrastructure/bullmq/cola-envios.js';
import { abrirColaPruebasFe, EVENTO_ERROR_COLA_PRUEBAS_FE, type ColaPruebasFeAbierta } from './infrastructure/bullmq/cola-pruebas.js';
import { CatalogosSunatCatalogo } from './infrastructure/catalogos/catalogos-sunat.catalogo.js';
import { ProveedoresFeCatalogo } from './infrastructure/catalogos/proveedores-fe.catalogo.js';
import { TasaIgvCatalogo } from './infrastructure/catalogos/tasa-igv.catalogo.js';
import { LectorCertificadoForge } from './infrastructure/forge/lector-certificado.forge.js';
import { EmpresaEmisoraOrg } from './infrastructure/org/empresa-emisora.org.js';
import { PadronAdquirenteOrg } from './infrastructure/org/padron-adquirente.org.js';
import { EstablecimientoPrincipalOrg } from './infrastructure/org/establecimiento-principal.org.js';
import { SucursalesEmisorasOrg } from './infrastructure/org/sucursales-emisoras.org.js';
import { DiasAvisoParametros } from './infrastructure/parametros/dias-aviso.parametros.js';
import { PlazoEnvioParametros } from './infrastructure/parametros/plazo-envio.parametros.js';
import { BarrerReintentosEnvio } from './application/barrer-reintentos-envio.js';
import { ReintentosEntreTenantsSql } from './infrastructure/typeorm/reintentos-entre-tenants.sql.js';
import { RepositorioReintentosTypeOrm } from './infrastructure/typeorm/reintentos.repositorio.js';
import { UmbralBoletaParametros } from './infrastructure/parametros/umbral-boleta.parametros.js';
import { EstadosCircuito, registrarMetricasCircuito } from './infrastructure/metricas-circuito.js';
import { CircuitBreaker } from './infrastructure/pse/circuit-breaker.js';
import { PseConCircuito } from './infrastructure/pse/pse-con-circuito.js';
import { CircuitoEnvioRedis } from './infrastructure/redis/circuito-envio.redis.js';
import { ComprobantesSinCdrSql } from './infrastructure/typeorm/comprobantes-sin-cdr.sql.js';
import { PseNubefact } from './infrastructure/pse/nubefact/pse.nubefact.js';
import { ResolutorPseMapa } from './infrastructure/pse/resolutor-pse.js';
import { PseSimulador } from './infrastructure/pse/simulador/pse.simulador.js';
import { GeneradorRepresentacionPdfkit } from './infrastructure/pdf/generador-representacion.pdfkit.js';
import { PseSunat } from './infrastructure/pse/sunat/pse.sunat.js';
import { RepositorioAvisosCertificadoTypeOrm } from './infrastructure/typeorm/avisos-certificado.repositorio.js';
import { CertificadosConAvisoPendienteSql, type EjecutorSql } from './infrastructure/typeorm/certificados-con-aviso-pendiente.sql.js';
import { ComprobantesDeEmpresaTypeOrm } from './infrastructure/typeorm/comprobantes-de-empresa.repositorio.js';
import { RepositorioComprobantesTypeOrm } from './infrastructure/typeorm/comprobantes.repositorio.js';
import { RepositorioEmisoresTypeOrm } from './infrastructure/typeorm/emisores.repositorio.js';
import { RepositorioEntregasTypeOrm } from './infrastructure/typeorm/entregas.repositorio.js';
import { RepositorioEnviosTypeOrm } from './infrastructure/typeorm/envios.repositorio.js';
import { RepositorioRepresentacionesTypeOrm } from './infrastructure/typeorm/representaciones.repositorio.js';
import { LecturaMonitorTypeOrm } from './infrastructure/typeorm/lectura-monitor.typeorm.js';
import { LecturaRegistroVentasTypeOrm } from './infrastructure/typeorm/lectura-registro-ventas.typeorm.js';
import { fabricaEscritorRegistro } from './infrastructure/fabrica-escritor-registro.js';
import { EscritorMonitorXlsx } from './infrastructure/xlsx/escritor-monitor.xlsx.js';
import { ComprobantesController } from './interface/comprobantes.controller.js';
import { EmisoresController } from './interface/emisores.controller.js';
import { MonitorController } from './interface/monitor.controller.js';
import { RegistroVentasController } from './interface/registro-ventas.controller.js';
import { reglasEntornoFe, type EntornoFe } from './interface/entorno-fe.js';
import { EntregasFeConsumidor } from './interface/entregas-fe.consumidor.js';
import { EnviosFeConsumidor } from './interface/envios-fe.consumidor.js';
import { PruebasFeConsumidor } from './interface/pruebas-fe.consumidor.js';

const DEPENDENCIAS_EMISOR = Symbol('DependenciasEmisor');
const COLA_PRUEBAS_ABIERTA = Symbol('ColaPruebasFeAbierta');
const COLA_ENVIOS_ABIERTA = Symbol('ColaEnviosFeAbierta');
const CLIENTE_REDIS_CIRCUITO = Symbol('ClienteRedisCircuitoFe');
const CIRCUITO_ENVIO = Symbol('CircuitoEnvioFe');
const ADAPTADORES_ENVIO = Symbol('AdaptadoresEnvioFe');
const COLA_RESUMENES_ABIERTA = Symbol('ColaResumenesFeAbierta');
const CIERRE_COLA_RESUMENES = Symbol('CierreColaResumenesFe');
const DEPENDENCIAS_ENVIO_ASINCRONO = Symbol('DependenciasEnvioAsincronoFe');
const DEPENDENCIAS_MONITOR = Symbol('DependenciasMonitorFe');
const EVENTO_ERROR_REDIS_CIRCUITO = 'fe.circuito.redis_error';
const CONTEXTO_LOG = 'Comprobantes';

export interface ComprobantesOpciones {
  /**
   * Módulos que exportan ConsultarEmpresa, ListarEmpresas, ConsultarSucursal y PADRON_RUC (OrgModule), CATALOGO_PORT (CatalogosModule),
   * BOVEDA_SECRETOS (SecretosModule), PARAMETRO_PORT (ParametrosModule), CORRELATIVO_PORT y SERIES_ACTIVAS_PORT
   * (CorrelativosModule), ARCHIVO_PORT y ARCHIVO_SISTEMA_PORT (ArchivosModule, spec 53) y NOTIFICACION_PORT
   * (NotificacionesModule, spec 59). La misma referencia que en la app: cada uno registra sus controladores.
   */
  imports: ModuleMetadata['imports'];
  /** FE_PRODUCCION_PERMITIDA y FE_SIMULADO_PERMITIDO (spec 50). */
  entorno: EntornoFe;
  /** Cola `fe-envios`, para el reenvío manual del monitor (spec 57). */
  redisUrl: string;
}

export interface ComprobantesWorkerOpciones {
  /** Para listar los emisores con aviso pendiente de todos los tenants, fuera de toda transacción. */
  dataSource: EjecutorSql;
  /** Módulo que exporta PARAMETRO_PORT (ParametrosModule). */
  imports: ModuleMetadata['imports'];
}

export interface ComprobantesPruebasOpciones {
  /** Cola `fe-pruebas`. */
  redisUrl: string;
  entorno: EntornoFe;
  /** Módulos que exportan ConsultarEmpresa, ListarEmpresas y ListarSucursales (OrgModule), CATALOGO_PORT (CatalogosModule) y BOVEDA_SECRETOS (SecretosModule). */
  imports: ModuleMetadata['imports'];
}

export interface ComprobantesEnviosOpciones {
  /** Cola `fe-envios` y circuito de envío compartido (spec 56b). */
  redisUrl: string;
  entorno: EntornoFe;
  /** Para leer el calendario de reintentos de todos los tenants (spec 56), fuera de toda transacción. */
  dataSource: EjecutorSql;
  /**
   * Módulos que exportan ConsultarEmpresa, ListarEmpresas y ConsultarSucursal (OrgModule), CATALOGO_PORT (CatalogosModule),
   * BOVEDA_SECRETOS (SecretosModule), ARCHIVO_SISTEMA_PORT (ArchivosModule.registrarWorker), NOTIFICACION_PORT
   * (NotificacionesModule.registerWorker, spec 59) y PARAMETRO_PORT (ParametrosModule, spec 56).
   */
  imports: ModuleMetadata['imports'];
}

/** Spec 56: log de error y Sentry con el evento como mensaje; los datos ya vienen sin adquirente (TR-RNF-026). */
function alertaCritica(logger: Logger, reportador: ReportadorErrores): Registrar {
  return (mensaje, datos) => {
    logger.error({ evento: mensaje, ...datos });
    reportador.reportar(new Error(mensaje), Object.fromEntries(Object.entries(datos).map(([clave, valor]) => [clave, String(valor)])));
  };
}

/** Spec 56: el calendario en la transacción del tenant y las lecturas entre tenants fuera de ella. */
function repositorioReintentos(unidadDeTrabajo: TypeOrmUnitOfWork, contexto: TenantContext, dataSource: EjecutorSql): RepositorioReintentosTypeOrm {
  return new RepositorioReintentosTypeOrm(unidadDeTrabajo, contexto, new ReintentosEntreTenantsSql(dataSource));
}

/** Spec 55: los repositorios completos, para que cada caso de uso tome lo suyo. */
type DependenciasResumenesWorker = DependenciasEnvioAsincrono &
  DependenciasConsultarTicket &
  DependenciasGenerarResumenes & {
    comprobantes: RepositorioComprobantesTypeOrm;
    resumenes: RepositorioResumenesTypeOrm;
    bajas: RepositorioBajasTypeOrm;
  };

/**
 * Spec 55: lo que comparten el envío del RC o RA, la consulta del ticket y la generación del resumen, sobre la
 * transacción activa del worker.
 */
function proveedorDependenciasEnvioAsincrono({ informar, avisar }: ComposicionEntrega): Provider {
  return {
    provide: DEPENDENCIAS_ENVIO_ASINCRONO,
    useFactory: (
      abierta: ColaResumenesFeAbierta,
      unidadDeTrabajo: TypeOrmUnitOfWork,
      contexto: TenantContext,
      reloj: Clock,
      ids: IdGenerator,
      publicador: EventPublisher,
      boveda: BovedaSecretos,
      catalogo: CatalogoPort,
      consultarEmpresa: ConsultarEmpresa,
      consultarSucursal: ConsultarSucursal,
      archivos: ArchivoSistemaPort,
      listarEmpresas: ListarEmpresas,
      parametros: ParametroPort,
      resolutor: ResolutorPseMapa,
    ): DependenciasResumenesWorker => ({
      unidadDeTrabajo,
      contexto,
      reloj,
      ids,
      publicador,
      comprobantes: new RepositorioComprobantesTypeOrm(unidadDeTrabajo, contexto),
      resumenes: new RepositorioResumenesTypeOrm(unidadDeTrabajo, contexto),
      bajas: new RepositorioBajasTypeOrm(unidadDeTrabajo, contexto),
      emisores: new RepositorioEmisoresTypeOrm(unidadDeTrabajo, contexto),
      empresas: new EmpresaEmisoraOrg(consultarEmpresa, listarEmpresas),
      sucursales: new SucursalesEmisorasOrg(consultarSucursal),
      catalogos: new CatalogosSunatCatalogo(catalogo),
      proveedores: new ProveedoresFeCatalogo(catalogo),
      boveda,
      resolutor,
      archivos: new ArchivosCpeArc(archivos, avisar),
      cola: abierta.cola,
      horaResumen: new HoraResumenParametros(parametros),
      informar,
      avisar,
    }),
    inject: [
      COLA_RESUMENES_ABIERTA,
      TypeOrmUnitOfWork,
      TENANT_CONTEXT,
      CLOCK,
      ID_GENERATOR,
      EVENT_PUBLISHER,
      BOVEDA_SECRETOS,
      CATALOGO_PORT,
      ConsultarEmpresa,
      ConsultarSucursal,
      ARCHIVO_SISTEMA_PORT,
      ListarEmpresas,
      PARAMETRO_PORT,
      ADAPTADORES_ENVIO,
    ],
  };
}

/** Los casos de uso del emisor reciben las mismas dependencias. */
function casoDeUsoDelEmisor<CasoDeUso>(clase: new (dependencias: DependenciasEmisor) => CasoDeUso): Provider {
  return { provide: clase, useFactory: (dependencias: DependenciasEmisor) => new clase(dependencias), inject: [DEPENDENCIAS_EMISOR] };
}

type Registrar = (mensaje: string, datos: Record<string, unknown>) => void;

/** Lo que cambia entre la API y el worker al armar la entrega del comprobante (spec 59). */
interface ComposicionEntrega {
  informar: Registrar;
  avisar: Registrar;
}

/**
 * `EntregarComprobante` sobre la `ObtenerRepresentacion` del mismo módulo, NOTIFICACION_PORT de los imports y
 * AUDITORIA (global).
 */
function proveedorEntregarComprobante({ informar, avisar }: ComposicionEntrega): Provider {
  return {
    provide: EntregarComprobante,
    useFactory: (
      unidadDeTrabajo: TypeOrmUnitOfWork,
      contexto: TenantContext,
      reloj: Clock,
      ids: IdGenerator,
      consultarEmpresa: ConsultarEmpresa,
      listarEmpresas: ListarEmpresas,
      representacion: ObtenerRepresentacion,
      notificaciones: NotificacionPort,
      auditoria: AuditoriaPort,
    ) =>
      new EntregarComprobante({
        unidadDeTrabajo,
        contexto,
        reloj,
        ids,
        comprobantes: new RepositorioComprobantesTypeOrm(unidadDeTrabajo, contexto),
        empresas: new EmpresaEmisoraOrg(consultarEmpresa, listarEmpresas),
        representacion,
        notificaciones,
        entregas: new RepositorioEntregasTypeOrm(unidadDeTrabajo, contexto),
        auditoria,
        informar,
        avisar,
      }),
    inject: [TypeOrmUnitOfWork, TENANT_CONTEXT, CLOCK, ID_GENERATOR, ConsultarEmpresa, ListarEmpresas, ObtenerRepresentacion, NOTIFICACION_PORT, AUDITORIA],
  };
}

/** La representación impresa con el ARCHIVO_PORT que la app tenga: en el worker, SIN_URL_DESCARGA. */
function proveedorObtenerRepresentacion(avisar: Registrar, archivoPort: symbol | null): Provider {
  return {
    provide: ObtenerRepresentacion,
    useFactory: (
      unidadDeTrabajo: TypeOrmUnitOfWork,
      contexto: TenantContext,
      catalogo: CatalogoPort,
      consultarEmpresa: ConsultarEmpresa,
      listarEmpresas: ListarEmpresas,
      sistema: ArchivoSistemaPort,
      archivos?: ArchivoPort,
    ) =>
      new ObtenerRepresentacion({
        unidadDeTrabajo,
        comprobantes: new RepositorioComprobantesTypeOrm(unidadDeTrabajo, contexto),
        emisores: new RepositorioEmisoresTypeOrm(unidadDeTrabajo, contexto),
        empresas: new EmpresaEmisoraOrg(consultarEmpresa, listarEmpresas),
        catalogos: new CatalogosSunatCatalogo(catalogo),
        representaciones: new RepositorioRepresentacionesTypeOrm(unidadDeTrabajo, contexto),
        archivos: new ArchivosRepresentacionArc(sistema, archivos ?? SIN_URL_DESCARGA),
        generador: new GeneradorRepresentacionPdfkit(),
        avisar,
      }),
    inject: [TypeOrmUnitOfWork, TENANT_CONTEXT, CATALOGO_PORT, ConsultarEmpresa, ListarEmpresas, ARCHIVO_SISTEMA_PORT, ...(archivoPort ? [archivoPort] : [])],
  };
}

/**
 * El simulador solo existe donde el ambiente lo permite: en los demás, un emisor SIMULADO no tiene adaptador. Con
 * `circuito` (el envío de comprobantes, spec 56b), SUNAT va detrás del circuito compartido en Redis.
 */
function adaptadoresPse(
  reglas: ReglasEntornoFe,
  reloj: Clock,
  proveedores: ProveedoresFeCatalogo,
  informar: Registrar,
  circuito: CircuitoEnvio | null = null,
): Record<string, PseOsePort> {
  const sunat = new PseSunat(proveedores, new CircuitBreaker(reloj), informar);
  const reales = {
    [PROVEEDORES_CON_ADAPTADOR.nubefact]: new PseNubefact(new CircuitBreaker(reloj)),
    [PROVEEDORES_CON_ADAPTADOR.sunat]: circuito ? new PseConCircuito(PROVEEDORES_CON_ADAPTADOR.sunat, sunat, circuito) : sunat,
  };
  return reglas.simuladoPermitido ? { ...reales, [PROVEEDORES_CON_ADAPTADOR.simulado]: new PseSimulador() } : reales;
}

/** Spec 56b: cierra el cliente Redis del circuito con la app. */
class CierreRedisCircuito implements OnModuleDestroy {
  constructor(private readonly redis: Redis) {}

  onModuleDestroy(): void {
    this.redis.disconnect();
  }
}

/** Solo el nombre del error: el mensaje de Redis puede llevar la URL con su clave. */
function proveedorColaEnvios(redisUrl: string, logger: Logger): Provider {
  return {
    provide: COLA_ENVIOS_ABIERTA,
    useFactory: (): ColaEnviosFeAbierta => abrirColaEnviosFe(redisUrl, (error) => logger.warn({ evento: EVENTO_ERROR_COLA_ENVIOS_FE, error: error.name })),
  };
}

/** Spec 57: el monitor de comprobantes, con ALCANCE_ACTOR de SeguridadModule y AUDITORIA (globales). */
function proveedoresMonitor(logger: Logger): Provider[] {
  const delMonitor = <CasoDeUso>(clase: new (dependencias: DependenciasMonitor) => CasoDeUso): Provider => ({
    provide: clase,
    useFactory: (dependencias: DependenciasMonitor) => new clase(dependencias),
    inject: [DEPENDENCIAS_MONITOR],
  });
  return [
    {
      provide: DEPENDENCIAS_MONITOR,
      useFactory: (unidadDeTrabajo: TypeOrmUnitOfWork, contexto: TenantContext, reloj: Clock, alcanceActor: AlcanceActor): DependenciasMonitor => ({
        unidadDeTrabajo,
        contexto,
        reloj,
        alcanceActor,
        lectura: new LecturaMonitorTypeOrm(unidadDeTrabajo, contexto),
      }),
      inject: [TypeOrmUnitOfWork, TENANT_CONTEXT, CLOCK, ALCANCE_ACTOR],
    },
    delMonitor(ListarComprobantesMonitor),
    delMonitor(ContarComprobantesPorEstado),
    {
      provide: ConsultarComprobanteMonitor,
      useFactory: (dependencias: DependenciasMonitor, unidadDeTrabajo: TypeOrmUnitOfWork, contexto: TenantContext) =>
        new ConsultarComprobanteMonitor({ ...dependencias, comprobantes: new RepositorioComprobantesTypeOrm(unidadDeTrabajo, contexto) }),
      inject: [DEPENDENCIAS_MONITOR, TypeOrmUnitOfWork, TENANT_CONTEXT],
    },
    {
      provide: ReenviarComprobante,
      useFactory: (dependencias: DependenciasMonitor, auditoria: AuditoriaPort, abierta: ColaEnviosFeAbierta) =>
        new ReenviarComprobante({ ...dependencias, auditoria, cola: abierta.cola }),
      inject: [DEPENDENCIAS_MONITOR, AUDITORIA, COLA_ENVIOS_ABIERTA],
    },
    {
      provide: ObtenerUrlArchivoCpe,
      useFactory: (dependencias: DependenciasMonitor, sistema: ArchivoSistemaPort, archivos: ArchivoPort) =>
        new ObtenerUrlArchivoCpe({ ...dependencias, archivos: new ArchivosCpeArc(sistema, (mensaje, datos) => logger.warn({ evento: mensaje, ...datos }), archivos) }),
      inject: [DEPENDENCIAS_MONITOR, ARCHIVO_SISTEMA_PORT, ARCHIVO_PORT],
    },
    {
      provide: ExportarComprobantes,
      useFactory: (dependencias: DependenciasMonitor, auditoria: AuditoriaPort) =>
        new ExportarComprobantes({ ...dependencias, auditoria, avisar: (mensaje, datos) => logger.warn({ evento: mensaje, ...datos }) }),
      inject: [DEPENDENCIAS_MONITOR, AUDITORIA],
    },
    { provide: FABRICA_ESCRITOR_MONITOR, useValue: ((destino) => new EscritorMonitorXlsx(destino)) satisfies FabricaEscritorMonitor },
  ];
}

/** Spec 119: el registro de ventas, con AUDITORIA (global). */
function proveedoresRegistroVentas(logger: Logger): Provider[] {
  return [
    {
      provide: ExportarRegistroVentas,
      useFactory: (
        unidadDeTrabajo: TypeOrmUnitOfWork,
        contexto: TenantContext,
        consultarEmpresa: ConsultarEmpresa,
        listarEmpresas: ListarEmpresas,
        catalogo: CatalogoPort,
        auditoria: AuditoriaPort,
      ) =>
        new ExportarRegistroVentas({
          unidadDeTrabajo,
          empresas: new EmpresaEmisoraOrg(consultarEmpresa, listarEmpresas),
          emisores: new RepositorioEmisoresTypeOrm(unidadDeTrabajo, contexto),
          catalogos: new CatalogosSunatCatalogo(catalogo),
          lectura: new LecturaRegistroVentasTypeOrm(unidadDeTrabajo, contexto),
          auditoria,
          avisar: (mensaje, datos) => logger.warn({ evento: mensaje, ...datos }),
        }),
      inject: [TypeOrmUnitOfWork, TENANT_CONTEXT, ConsultarEmpresa, ListarEmpresas, CATALOGO_PORT, AUDITORIA],
    },
    { provide: FABRICA_ESCRITOR_REGISTRO, useValue: fabricaEscritorRegistro },
  ];
}

/** Cierra una cola de FE con la app (app.close() en pruebas y apagado). */
class CierreColaFe implements OnModuleDestroy {
  constructor(private readonly abierta: { cerrar(): Promise<void> }) {}

  onModuleDestroy(): Promise<void> {
    return this.abierta.cerrar();
  }
}

// Usa los tokens de KernelInfraModule y AUDITORIA de AuditoriaModule (globales), que la app debe importar.
// Las entidades ENTIDADES_FE van en el DataSource de la app.
@Module({})
export class ComprobantesModule {
  /** El emisor electrónico por HTTP (`/v1/fe/emisores`), para apps/api. */
  static register({ imports, entorno, redisUrl }: ComprobantesOpciones): DynamicModule {
    const reglas = reglasEntornoFe(entorno);
    const logger = new Logger(CONTEXTO_LOG);
    return {
      module: ComprobantesModule,
      imports,
      controllers: [EmisoresController, ComprobantesController, MonitorController, RegistroVentasController],
      providers: [
        proveedorColaEnvios(redisUrl, logger),
        { provide: CierreColaFe, useFactory: (abierta: ColaEnviosFeAbierta) => new CierreColaFe(abierta), inject: [COLA_ENVIOS_ABIERTA] },
        ...proveedoresMonitor(logger),
        ...proveedoresRegistroVentas(logger),
        {
          provide: EmitirNota,
          useFactory: (
            unidadDeTrabajo: TypeOrmUnitOfWork,
            contexto: TenantContext,
            reloj: Clock,
            ids: IdGenerator,
            publicador: EventPublisher,
            auditoria: AuditoriaPort,
            catalogo: CatalogoPort,
            series: SeriesActivasPort,
            correlativo: CorrelativoPort,
          ) =>
            new EmitirNota({
              unidadDeTrabajo,
              contexto,
              reloj,
              ids,
              publicador,
              auditoria,
              emisores: new RepositorioEmisoresTypeOrm(unidadDeTrabajo, contexto),
              series,
              correlativo,
              catalogos: new CatalogosSunatCatalogo(catalogo),
              comprobantes: new RepositorioComprobantesTypeOrm(unidadDeTrabajo, contexto),
              entorno: reglas,
            }),
          inject: [TypeOrmUnitOfWork, TENANT_CONTEXT, CLOCK, ID_GENERATOR, EVENT_PUBLISHER, AUDITORIA, CATALOGO_PORT, SERIES_ACTIVAS_PORT, CORRELATIVO_PORT],
        },
        {
          provide: SolicitarBaja,
          useFactory: (
            unidadDeTrabajo: TypeOrmUnitOfWork,
            contexto: TenantContext,
            reloj: Clock,
            ids: IdGenerator,
            publicador: EventPublisher,
            auditoria: AuditoriaPort,
            parametros: ParametroPort,
          ) =>
            new SolicitarBaja({
              unidadDeTrabajo,
              contexto,
              reloj,
              ids,
              publicador,
              auditoria,
              plazo: new PlazoBajaParametros(parametros),
              comprobantes: new RepositorioComprobantesTypeOrm(unidadDeTrabajo, contexto),
              bajas: new RepositorioBajasTypeOrm(unidadDeTrabajo, contexto),
              resumenes: new RepositorioResumenesTypeOrm(unidadDeTrabajo, contexto),
            }),
          inject: [TypeOrmUnitOfWork, TENANT_CONTEXT, CLOCK, ID_GENERATOR, EVENT_PUBLISHER, AUDITORIA, PARAMETRO_PORT],
        },
        {
          provide: COMPROBANTE_PORT,
          useFactory: (
            unidadDeTrabajo: TypeOrmUnitOfWork,
            contexto: TenantContext,
            reloj: Clock,
            ids: IdGenerator,
            publicador: EventPublisher,
            catalogo: CatalogoPort,
            parametros: ParametroPort,
            padron: PadronRucPort,
            consultarSucursal: ConsultarSucursal,
            series: SeriesActivasPort,
            correlativo: CorrelativoPort,
            notas: EmitirNota,
            baja: SolicitarBaja,
          ): ComprobantePort => {
            const emision = new EmitirComprobante({
              unidadDeTrabajo,
              contexto,
              reloj,
              ids,
              publicador,
              emisores: new RepositorioEmisoresTypeOrm(unidadDeTrabajo, contexto),
              sucursales: new SucursalesEmisorasOrg(consultarSucursal),
              series,
              correlativo,
              catalogos: new CatalogosSunatCatalogo(catalogo),
              tasas: new TasaIgvCatalogo(catalogo, reloj),
              umbral: new UmbralBoletaParametros(parametros),
              padron: new PadronAdquirenteOrg(padron, (mensaje, datos) => logger.warn({ evento: mensaje, ...datos })),
              comprobantes: new RepositorioComprobantesTypeOrm(unidadDeTrabajo, contexto),
              entorno: reglas,
            });
            return {
              emitir: (comando) => emision.emitir(comando),
              emitirNotaCredito: (comando) => notas.emitirNotaCredito(comando),
              emitirNotaDebito: (comando) => notas.emitirNotaDebito(comando),
              solicitarBaja: (comando) => baja.ejecutar(comando),
            };
          },
          inject: [
            TypeOrmUnitOfWork,
            TENANT_CONTEXT,
            CLOCK,
            ID_GENERATOR,
            EVENT_PUBLISHER,
            CATALOGO_PORT,
            PARAMETRO_PORT,
            PADRON_RUC,
            ConsultarSucursal,
            SERIES_ACTIVAS_PORT,
            CORRELATIVO_PORT,
            EmitirNota,
            SolicitarBaja,
          ],
        },
        {
          provide: CONTEO_COMPROBANTES_PORT,
          useFactory: (unidadDeTrabajo: TypeOrmUnitOfWork, contexto: TenantContext): ConteoComprobantesPort =>
            new ContarComprobantesDeAdquirente({ unidadDeTrabajo, lectura: new ComprobantesDeAdquirenteTypeOrm(unidadDeTrabajo, contexto) }),
          inject: [TypeOrmUnitOfWork, TENANT_CONTEXT],
        },
        {
          provide: EmitirComprobanteAuditado,
          useFactory: (unidadDeTrabajo: TypeOrmUnitOfWork, auditoria: AuditoriaPort, emision: ComprobantePort) =>
            new EmitirComprobanteAuditado({ unidadDeTrabajo, auditoria, emision }),
          inject: [TypeOrmUnitOfWork, AUDITORIA, COMPROBANTE_PORT],
        },
        {
          provide: ConsultarComprobante,
          useFactory: (unidadDeTrabajo: TypeOrmUnitOfWork, contexto: TenantContext) =>
            new ConsultarComprobante({
              unidadDeTrabajo,
              comprobantes: new RepositorioComprobantesTypeOrm(unidadDeTrabajo, contexto),
              bajas: new RepositorioBajasTypeOrm(unidadDeTrabajo, contexto),
            }),
          inject: [TypeOrmUnitOfWork, TENANT_CONTEXT],
        },
        proveedorObtenerRepresentacion((mensaje, datos) => logger.warn({ evento: mensaje, ...datos }), ARCHIVO_PORT),
        // Spec 59: el reenvío manual del comprobante por TR-NOT.
        proveedorEntregarComprobante({
          informar: (mensaje, datos) => logger.log({ evento: mensaje, ...datos }),
          avisar: (mensaje, datos) => logger.warn({ evento: mensaje, ...datos }),
        }),
        {
          provide: DEPENDENCIAS_EMISOR,
          useFactory: (
            unidadDeTrabajo: TypeOrmUnitOfWork,
            contexto: TenantContext,
            reloj: Clock,
            ids: IdGenerator,
            publicador: EventPublisher,
            auditoria: AuditoriaPort,
            boveda: BovedaSecretos,
            catalogo: CatalogoPort,
            consultarEmpresa: ConsultarEmpresa,
            listarEmpresas: ListarEmpresas,
          ): DependenciasEmisor => ({
            unidadDeTrabajo,
            contexto,
            reloj,
            ids,
            publicador,
            auditoria,
            boveda,
            emisores: new RepositorioEmisoresTypeOrm(unidadDeTrabajo, contexto),
            comprobantesDeEmpresa: new ComprobantesDeEmpresaTypeOrm(unidadDeTrabajo, contexto),
            empresas: new EmpresaEmisoraOrg(consultarEmpresa, listarEmpresas),
            proveedores: new ProveedoresFeCatalogo(catalogo),
            lector: new LectorCertificadoForge(),
            entorno: reglas,
          }),
          inject: [TypeOrmUnitOfWork, TENANT_CONTEXT, CLOCK, ID_GENERATOR, EVENT_PUBLISHER, AUDITORIA, BOVEDA_SECRETOS, CATALOGO_PORT, ConsultarEmpresa, ListarEmpresas],
        },
        casoDeUsoDelEmisor(ConsultarEmisor),
        casoDeUsoDelEmisor(ListarEmisores),
        casoDeUsoDelEmisor(ConfigurarEmisor),
        casoDeUsoDelEmisor(CargarCertificado),
        casoDeUsoDelEmisor(SolicitarPruebaEmisor),
        casoDeUsoDelEmisor(HabilitarProduccion),
      ],
      // COMPROBANTE_PORT: la emisión y las notas en proceso para los productos del monorepo, en su transacción (specs 51 y 54).
      exports: [COMPROBANTE_PORT, CONTEO_COMPROBANTES_PORT],
    };
  }

  /** La tarea diaria de avisos de certificados por vencer, para apps/worker. Sin HTTP ni bóveda. */
  static registerWorker({ dataSource, imports }: ComprobantesWorkerOpciones): DynamicModule {
    const logger = new Logger(CONTEXTO_LOG);
    return {
      module: ComprobantesModule,
      imports,
      providers: [
        {
          provide: AvisarCertificadosPorVencer,
          useFactory: (
            unidadDeTrabajo: TypeOrmUnitOfWork,
            contexto: TenantContext,
            reloj: Clock,
            ids: IdGenerator,
            publicador: EventPublisher,
            parametros: ParametroPort,
          ) =>
            new AvisarCertificadosPorVencer({
              unidadDeTrabajo,
              contexto,
              reloj,
              ids,
              publicador,
              emisores: new RepositorioEmisoresTypeOrm(unidadDeTrabajo, contexto),
              avisos: new RepositorioAvisosCertificadoTypeOrm(unidadDeTrabajo, new CertificadosConAvisoPendienteSql(dataSource)),
              diasAviso: new DiasAvisoParametros(parametros),
              informar: (mensaje, datos) => logger.log({ evento: mensaje, ...datos }),
              avisar: (mensaje, datos) => logger.warn({ evento: mensaje, ...datos }),
            }),
          inject: [TypeOrmUnitOfWork, TENANT_CONTEXT, CLOCK, ID_GENERATOR, EVENT_PUBLISHER, PARAMETRO_PORT],
        },
      ],
      exports: [AvisarCertificadosPorVencer],
    };
  }

  /**
   * La prueba en beta en apps/worker (spec 50): el consumidor de `fe.prueba.solicitada` (EventosModule.registrarWorker
   * lo descubre por `@SuscribirEvento`), que encola en `fe-pruebas`, y `EjecutarPruebaEmisor`, que procesa esa cola.
   * Aparte de `registerWorker` para que el CLI de avisos no abra la cola.
   */
  static registerPruebas({ redisUrl, entorno, imports }: ComprobantesPruebasOpciones): DynamicModule {
    const logger = new Logger(CONTEXTO_LOG);
    const reglas = reglasEntornoFe(entorno);
    return {
      module: ComprobantesModule,
      imports,
      providers: [
        {
          provide: COLA_PRUEBAS_ABIERTA,
          // Solo el nombre del error: el mensaje de Redis puede llevar la URL con su clave.
          useFactory: (): ColaPruebasFeAbierta =>
            abrirColaPruebasFe(redisUrl, (error) => logger.warn({ evento: EVENTO_ERROR_COLA_PRUEBAS_FE, error: error.name })),
        },
        { provide: CierreColaFe, useFactory: (abierta: ColaPruebasFeAbierta) => new CierreColaFe(abierta), inject: [COLA_PRUEBAS_ABIERTA] },
        {
          provide: PruebasFeConsumidor,
          useFactory: (abierta: ColaPruebasFeAbierta) => new PruebasFeConsumidor(new EncolarPruebaEmisor(abierta.cola)),
          inject: [COLA_PRUEBAS_ABIERTA],
        },
        {
          provide: EjecutarPruebaEmisor,
          useFactory: (
            unidadDeTrabajo: TypeOrmUnitOfWork,
            contexto: TenantContext,
            reloj: Clock,
            publicador: EventPublisher,
            boveda: BovedaSecretos,
            catalogo: CatalogoPort,
            consultarEmpresa: ConsultarEmpresa,
            listarSucursales: ListarSucursales,
            listarEmpresas: ListarEmpresas,
          ) => {
            const proveedores = new ProveedoresFeCatalogo(catalogo);
            const informar: Registrar = (mensaje, datos) => logger.log({ evento: mensaje, ...datos });
            return new EjecutarPruebaEmisor({
              unidadDeTrabajo,
              contexto,
              reloj,
              publicador,
              emisores: new RepositorioEmisoresTypeOrm(unidadDeTrabajo, contexto),
              empresas: new EmpresaEmisoraOrg(consultarEmpresa, listarEmpresas),
              establecimientos: new EstablecimientoPrincipalOrg(listarSucursales),
              proveedores,
              boveda,
              resolutor: new ResolutorPseMapa(adaptadoresPse(reglas, reloj, proveedores, informar)),
              informar,
            });
          },
          inject: [TypeOrmUnitOfWork, TENANT_CONTEXT, CLOCK, EVENT_PUBLISHER, BOVEDA_SECRETOS, CATALOGO_PORT, ConsultarEmpresa, ListarSucursales, ListarEmpresas],
        },
      ],
      exports: [EjecutarPruebaEmisor],
    };
  }

  /**
   * El envío de comprobantes a SUNAT en apps/worker (spec 52): el consumidor de `cpe.emitido` (EventosModule.registrarWorker
   * lo descubre por `@SuscribirEvento`), que encola en `fe-envios`, y `EnviarComprobante`, que procesa esa cola. Mismos
   * adaptadores que la prueba en beta; el XML y el CDR van a TR-ARC por ARCHIVO_SISTEMA_PORT. También el consumidor de
   * `cpe.aceptado` (spec 59), que entrega el comprobante al adquirente por NOTIFICACION_PORT con el PDF A4, que asegura
   * aquí mismo, y el XML adjuntos. Spec 56b: SUNAT detrás del circuito compartido en Redis y `RecuperarCdrFaltante`
   * para el barrido del CDR que faltó.
   */
  static registerEnvios({ redisUrl, entorno, dataSource, imports }: ComprobantesEnviosOpciones): DynamicModule {
    const logger = new Logger(CONTEXTO_LOG);
    const reglas = reglasEntornoFe(entorno);
    const informar: Registrar = (mensaje, datos) => logger.log({ evento: mensaje, ...datos });
    const avisar: Registrar = (mensaje, datos) => logger.warn({ evento: mensaje, ...datos });
    return {
      module: ComprobantesModule,
      imports,
      providers: [
        proveedorColaEnvios(redisUrl, logger),
        { provide: CierreColaFe, useFactory: (abierta: ColaEnviosFeAbierta) => new CierreColaFe(abierta), inject: [COLA_ENVIOS_ABIERTA] },
        {
          provide: CLIENTE_REDIS_CIRCUITO,
          // Solo el nombre del error: el mensaje de Redis puede llevar la URL con su clave.
          useFactory: (): Redis => crearClienteRedis(redisUrl, (error) => logger.warn({ evento: EVENTO_ERROR_REDIS_CIRCUITO, error: error.name })),
        },
        { provide: CierreRedisCircuito, useFactory: (redis: Redis) => new CierreRedisCircuito(redis), inject: [CLIENTE_REDIS_CIRCUITO] },
        {
          provide: CIRCUITO_ENVIO,
          useFactory: (redis: Redis, reloj: Clock): CircuitoEnvio => {
            const estados = new EstadosCircuito();
            registrarMetricasCircuito(estados);
            return new CircuitoEnvioRedis(redis, reloj, estados, informar, avisar);
          },
          inject: [CLIENTE_REDIS_CIRCUITO, CLOCK],
        },
        {
          provide: ADAPTADORES_ENVIO,
          useFactory: (reloj: Clock, catalogo: CatalogoPort, circuito: CircuitoEnvio) =>
            new ResolutorPseMapa(adaptadoresPse(reglas, reloj, new ProveedoresFeCatalogo(catalogo), informar, circuito)),
          inject: [CLOCK, CATALOGO_PORT, CIRCUITO_ENVIO],
        },
        {
          provide: RecuperarCdrFaltante,
          useFactory: (
            unidadDeTrabajo: TypeOrmUnitOfWork,
            contexto: TenantContext,
            reloj: Clock,
            ids: IdGenerator,
            boveda: BovedaSecretos,
            catalogo: CatalogoPort,
            consultarEmpresa: ConsultarEmpresa,
            consultarSucursal: ConsultarSucursal,
            archivos: ArchivoSistemaPort,
            listarEmpresas: ListarEmpresas,
            resolutor: ResolutorPseMapa,
          ) =>
            new RecuperarCdrFaltante({
              unidadDeTrabajo,
              contexto,
              reloj,
              ids,
              comprobantes: new RepositorioComprobantesTypeOrm(unidadDeTrabajo, contexto),
              envios: new RepositorioEnviosTypeOrm(unidadDeTrabajo, contexto),
              emisores: new RepositorioEmisoresTypeOrm(unidadDeTrabajo, contexto),
              empresas: new EmpresaEmisoraOrg(consultarEmpresa, listarEmpresas),
              sucursales: new SucursalesEmisorasOrg(consultarSucursal),
              catalogos: new CatalogosSunatCatalogo(catalogo),
              proveedores: new ProveedoresFeCatalogo(catalogo),
              boveda,
              resolutor,
              archivos: new ArchivosCpeArc(archivos, avisar),
              sinCdr: new ComprobantesSinCdrSql(dataSource),
              informar,
              avisar,
            }),
          inject: [
            TypeOrmUnitOfWork,
            TENANT_CONTEXT,
            CLOCK,
            ID_GENERATOR,
            BOVEDA_SECRETOS,
            CATALOGO_PORT,
            ConsultarEmpresa,
            ConsultarSucursal,
            ARCHIVO_SISTEMA_PORT,
            ListarEmpresas,
            ADAPTADORES_ENVIO,
          ],
        },
        {
          provide: EnviosFeConsumidor,
          useFactory: (abierta: ColaEnviosFeAbierta) => new EnviosFeConsumidor(new EncolarEnvioComprobante(abierta.cola)),
          inject: [COLA_ENVIOS_ABIERTA],
        },
        // Spec 55: resumen diario y comunicación de baja por `sendSummary`, con la cola `fe-resumenes`.
        {
          provide: COLA_RESUMENES_ABIERTA,
          // Solo el nombre del error: el mensaje de Redis puede llevar la URL con su clave.
          useFactory: (): ColaResumenesFeAbierta =>
            abrirColaResumenesFe(redisUrl, (error) => logger.warn({ evento: EVENTO_ERROR_COLA_RESUMENES_FE, error: error.name })),
        },
        { provide: CIERRE_COLA_RESUMENES, useFactory: (abierta: ColaResumenesFeAbierta) => new CierreColaFe(abierta), inject: [COLA_RESUMENES_ABIERTA] },
        {
          provide: ResumenesFeConsumidor,
          useFactory: (abierta: ColaResumenesFeAbierta) => new ResumenesFeConsumidor(abierta.cola),
          inject: [COLA_RESUMENES_ABIERTA],
        },
        proveedorDependenciasEnvioAsincrono({ informar, avisar }),
        {
          provide: EnviarDocumentoAsincrono,
          useFactory: (dependencias: DependenciasEnvioAsincrono) => new EnviarDocumentoAsincrono(dependencias),
          inject: [DEPENDENCIAS_ENVIO_ASINCRONO],
        },
        {
          provide: ConsultarTicket,
          useFactory: (dependencias: DependenciasConsultarTicket) => new ConsultarTicket(dependencias),
          inject: [DEPENDENCIAS_ENVIO_ASINCRONO],
        },
        {
          provide: BarrerResumenes,
          useFactory: (
            dependencias: DependenciasResumenesWorker,
            enviar: EnviarDocumentoAsincrono,
            consultar: ConsultarTicket,
          ) =>
            new BarrerResumenes({
              ...dependencias,
              emisores: new EmisoresConResumenPendienteSql(dataSource),
              generar: new GenerarResumenesDebidos(dependencias),
              enviar,
              consultar,
            }),
          inject: [DEPENDENCIAS_ENVIO_ASINCRONO, EnviarDocumentoAsincrono, ConsultarTicket],
        },
        proveedorObtenerRepresentacion(avisar, null),
        proveedorEntregarComprobante({ informar, avisar }),
        {
          provide: BarrerReintentosEnvio,
          useFactory: (
            abierta: ColaEnviosFeAbierta,
            unidadDeTrabajo: TypeOrmUnitOfWork,
            contexto: TenantContext,
            reloj: Clock,
            publicador: EventPublisher,
            reportador: ReportadorErrores = REPORTADOR_SIN_ENVIO,
          ) =>
            new BarrerReintentosEnvio({
              unidadDeTrabajo,
              contexto,
              reloj,
              publicador,
              reintentos: repositorioReintentos(unidadDeTrabajo, contexto, dataSource),
              comprobantes: new RepositorioComprobantesTypeOrm(unidadDeTrabajo, contexto),
              cola: abierta.cola,
              avisar,
              alertar: alertaCritica(logger, reportador),
            }),
          inject: [COLA_ENVIOS_ABIERTA, TypeOrmUnitOfWork, TENANT_CONTEXT, CLOCK, EVENT_PUBLISHER, { token: REPORTADOR_ERRORES, optional: true }],
        },
        {
          provide: EntregasFeConsumidor,
          useFactory: (entregar: EntregarComprobante) => new EntregasFeConsumidor(entregar),
          inject: [EntregarComprobante],
        },
        {
          provide: EnviarComprobante,
          useFactory: (
            unidadDeTrabajo: TypeOrmUnitOfWork,
            contexto: TenantContext,
            reloj: Clock,
            ids: IdGenerator,
            publicador: EventPublisher,
            boveda: BovedaSecretos,
            catalogo: CatalogoPort,
            consultarEmpresa: ConsultarEmpresa,
            consultarSucursal: ConsultarSucursal,
            archivos: ArchivoSistemaPort,
            listarEmpresas: ListarEmpresas,
            parametros: ParametroPort,
            resolutor: ResolutorPseMapa,
            reportador: ReportadorErrores = REPORTADOR_SIN_ENVIO,
          ) => {
            const proveedores = new ProveedoresFeCatalogo(catalogo);
            return new EnviarComprobante({
              unidadDeTrabajo,
              contexto,
              reloj,
              ids,
              publicador,
              comprobantes: new RepositorioComprobantesTypeOrm(unidadDeTrabajo, contexto),
              envios: new RepositorioEnviosTypeOrm(unidadDeTrabajo, contexto),
              emisores: new RepositorioEmisoresTypeOrm(unidadDeTrabajo, contexto),
              empresas: new EmpresaEmisoraOrg(consultarEmpresa, listarEmpresas),
              sucursales: new SucursalesEmisorasOrg(consultarSucursal),
              catalogos: new CatalogosSunatCatalogo(catalogo),
              proveedores,
              boveda,
              resolutor,
              archivos: new ArchivosCpeArc(archivos, avisar),
              reintentos: repositorioReintentos(unidadDeTrabajo, contexto, dataSource),
              plazo: new PlazoEnvioParametros(parametros),
              informar,
              avisar,
              alertar: alertaCritica(logger, reportador),
            });
          },
          inject: [
            TypeOrmUnitOfWork,
            TENANT_CONTEXT,
            CLOCK,
            ID_GENERATOR,
            EVENT_PUBLISHER,
            BOVEDA_SECRETOS,
            CATALOGO_PORT,
            ConsultarEmpresa,
            ConsultarSucursal,
            ARCHIVO_SISTEMA_PORT,
            ListarEmpresas,
            PARAMETRO_PORT,
            ADAPTADORES_ENVIO,
            { token: REPORTADOR_ERRORES, optional: true },
          ],
        },
      ],
      exports: [EnviarComprobante, BarrerReintentosEnvio, RecuperarCdrFaltante, EnviarDocumentoAsincrono, ConsultarTicket, BarrerResumenes],
    };
  }
}
