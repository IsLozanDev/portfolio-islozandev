import { Logger, Module, type DynamicModule } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { AuditoriaModule, crearAutorizadorSolicitudArco } from '@vitrina/plataforma/auditoria';
import { CALENDARIO_PORT, CatalogosModule, type CalendarioPort } from '@vitrina/plataforma/catalogos';
import { CmsModule, crearAutorizadorPagina, crearAutorizadorSitio } from '@vitrina/plataforma/cms';
import { ComprobantesModule, CONTEO_COMPROBANTES_PORT, type ConteoComprobantesPort, type EntornoFe } from '@vitrina/plataforma/comprobantes';
import type { Clock, IdGenerator, TenantContext } from '@vitrina/plataforma/kernel';
import { CorrelativosModule, SembrarSeriesIniciales } from '@vitrina/plataforma/correlativos';
import { EdgeModule } from '@vitrina/plataforma/edge';
import { EventosModule, type OpcionesEsquemas, type PoliticaReintentos } from '@vitrina/plataforma/eventos';
import {
  CLOCK,
  HttpExceptionFilter,
  ID_GENERATOR,
  KernelInfraModule,
  REPORTADOR_ERRORES,
  REPORTADOR_SIN_ENVIO,
  TENANT_CONTEXT,
  TypeOrmUnitOfWork,
  type KernelInfraOptions,
  type ReportadorErrores,
} from '@vitrina/plataforma/kernel-infra';
import { IDENTIDAD, IdentidadModule, type IdentidadPort, type ProveedorElegido } from '@vitrina/plataforma/identidad';
import { ObservabilidadModule, type ObservabilidadOpciones } from '@vitrina/plataforma/observabilidad';
import {
  CambiarEstadoTenant,
  CrearTenant,
  GestionarSuscripcion,
  OrgModule,
  PADRON_RUC,
  RegistrarEmpresa,
  SuscripcionRepositorioTypeOrm,
  TenantRepositorioTypeOrm,
  VALIDADOR_LOGO_PORT,
} from '@vitrina/plataforma/org';
import { DefinicionesRepositorioTypeOrm, PARAMETRO_PORT, ParametrosModule, type ParametroPort } from '@vitrina/plataforma/parametros';
import { CONSENTIMIENTO_PORT, PERSONA_PORT, PersonasModule, VerificadorReferenciasPer, type ConsentimientoPort, type PersonaPort } from '@vitrina/plataforma/personas';
import { ARCHIVO_PORT, ARCHIVO_SISTEMA_PORT, ArchivosModule, type ArchivoPort, type ArchivoSistemaPort } from '@vitrina/plataforma/archivos';
import { InvitarPropietario, ResolverPermisos, SeguridadModule, type SeguridadOpciones } from '@vitrina/plataforma/seguridad';
import { SecretosModule, type ClavesMaestras } from '@vitrina/plataforma/secretos';
import {
  ANONIMIZACION_MENSAJES_PORT,
  NOTIFICACION_PORT,
  NotificacionesModule,
  type AnonimizacionMensajesPort,
  type EntornoNotificaciones,
  type NotificacionPort,
} from '@vitrina/plataforma/notificaciones';
import { ReportesModule } from '@vitrina/plataforma/reportes';
import { ParametrosCalendarioCfg } from './catalogos/parametros-calendario.js';
import { VerificadorOperadorOrg } from './catalogos/verificador-operador.js';
import { CatalogoController } from './eventos/catalogo.controller.js';
import { FallidosController } from './eventos/fallidos.controller.js';
import { ConfiguracionCuotaParametros } from './identidad/configuracion-cuota.parametros.js';
import { HasherDocumentoObservabilidad } from './identidad/hasher-documento.js';
import { PadronRucIdentidad } from './identidad/padron-ruc.identidad.js';
import { ValidadorLogoArchivos } from './org/validador-logo.archivos.js';
import { PlanDelTenantOrg } from './identidad/plan-del-tenant.org.js';
import { VerificadorOperadorIdentidad } from './identidad/verificador-operador.js';
import { AltaTenant } from './org/alta-tenant.js';
import { AltaTenantController } from './org/alta-tenant.controller.js';
import { ConsolaTenantsController } from './org/consola-tenants.controller.js';
import { ConsolaTenants } from './org/consulta-tenants.js';
import { ConsultaTenantsTypeOrm } from './org/consulta-tenants.typeorm.js';
import { EmpresasController } from './org/empresas.controller.js';
import { ExigirOperador } from './org/operador.js';
import { AlmacenCompiladoArchivos } from './auditoria/almacen-compilado.archivos.js';
import { AportantePersonas } from './auditoria/aportante-personas.personas.js';
import { CalendarioArcoCatalogos } from './auditoria/calendario-arco.catalogos.js';
import { CorreoTitularNotificaciones } from './auditoria/correo-titular.notificaciones.js';
import { EjecutorCancelacionComprobantes } from './auditoria/ejecutor-comprobantes.comprobantes.js';
import { EjecutorCancelacionNotificaciones } from './auditoria/ejecutor-notificaciones.notificaciones.js';
import { EjecutorCancelacionPersonas } from './auditoria/ejecutor-personas.personas.js';
import { DatosTenantsAfectadosOrg } from './auditoria/datos-tenants-afectados.org.js';
import { DocumentoIdentidadArchivos } from './auditoria/documento-identidad.archivos.js';
import { PlazosArcoParametros } from './auditoria/plazos-arco.parametros.js';
import { TitularPersonaPersonas } from './auditoria/titular-persona.personas.js';
import { VerificadorOperadorIncidentes } from './auditoria/verificador-operador.js';
import { SucursalesController } from './org/sucursales.controller.js';
import { TenantsPorCodigoTypeOrm } from './org/tenants-por-codigo.typeorm.js';
import { UrlLogoEmpresaArchivos } from './org/url-logo-empresa.archivos.js';
import { UnidadesController } from './org/unidades.controller.js';
import { SaludController } from './salud/salud.controller.js';

const CONTEXTO_LOG_CUOTA = 'CuotaIdentidad';

export type AppOpciones = KernelInfraOptions &
  Omit<SeguridadOpciones, 'dataSource'> & {
    reintentosEventos: PoliticaReintentos;
    /** Spec 72: declaraciones que la API comprueba contra `sync.esquema_evento` al arrancar. */
    esquemasDeEventos: OpcionesEsquemas;
    /** Código del tenant operador: el único que da de alta tenants (spec 12). */
    tenantOperador: string;
    /** Logs JSON (spec 21). Las pruebas lo omiten y siguen con el logger de Nest. */
    observabilidad?: ObservabilidadOpciones;
    /** Spec 28. `salDocumento` es la misma de los logs (TR-RNF-111). */
    identidad: { proveedor: ProveedorElegido; decolectaToken?: string; salDocumento: string };
    /** Spec 33: bucket privado de TR-ARC. La URL y la secret key de Supabase son las de seguridad. */
    archivos: { bucket: string };
    /** Spec 41: claves maestras de la bóveda. Sin ellas (dev, pruebas) la bóveda lanza BovedaNoConfiguradaError al usarse. */
    clavesMaestras?: ClavesMaestras;
    /** Spec 42: Resend, remitente y sal del destino. Sin ellos (dev, pruebas) el webhook responde 503 y los envíos quedan ENCOLADO. */
    notificaciones?: EntornoNotificaciones;
    /** Spec 50: FE_PRODUCCION_PERMITIDA y FE_SIMULADO_PERMITIDO. Sin ellos (pruebas) ni producción ni simulador. */
    facturacion?: EntornoFe;
    /** Spec 84h: `GEOCODIFICACION_CONTACTO`. Sin él, la búsqueda de direcciones responde 503. */
    geocodificacionContacto?: string;
  };

const FACTURACION_SIN_PERMISOS: EntornoFe = { FE_PRODUCCION_PERMITIDA: 'false', FE_SIMULADO_PERMITIDO: 'false' };

@Module({})
export class AppModule {
  /** El DataSource llega ya inicializado desde main.ts; en pruebas puede no estarlo. */
  static register({ dataSource, validator, reintentosEventos, esquemasDeEventos, tenantOperador, observabilidad, identidad, archivos, clavesMaestras, notificaciones = {}, facturacion = FACTURACION_SIN_PERMISOS, geocodificacionContacto, ...seguridad }: AppOpciones): DynamicModule {
    // La misma referencia en AppModule y CatalogosModule: Nest crea una sola instancia (un solo Redis de cfg).
    const parametros = ParametrosModule.register({ redisUrl: seguridad.redisUrl });
    const registroCuota = new Logger(CONTEXTO_LOG_CUOTA);
    // La misma referencia en AppModule y OrgModule: una sola instancia de IdentidadModule (sus circuit breakers).
    const identidadModulo = IdentidadModule.register({
      proveedor: identidad.proveedor,
      decolectaToken: identidad.decolectaToken,
      hasher: new HasherDocumentoObservabilidad(identidad.salDocumento),
      imports: [parametros],
      planDelTenant: {
        useFactory: (unidadDeTrabajo: TypeOrmUnitOfWork, contexto: TenantContext) =>
          new PlanDelTenantOrg(new SuscripcionRepositorioTypeOrm(unidadDeTrabajo, contexto)),
        inject: [TypeOrmUnitOfWork, TENANT_CONTEXT],
      },
      configuracionCuota: {
        useFactory: (parametroPort: ParametroPort) =>
          new ConfiguracionCuotaParametros({
            parametros: parametroPort,
            definiciones: new DefinicionesRepositorioTypeOrm(dataSource),
            avisar: (mensaje, datos) => registroCuota.warn({ mensaje, ...datos }),
          }),
        inject: [PARAMETRO_PORT],
      },
      verificadorOperador: {
        useFactory: (unidadDeTrabajo: TypeOrmUnitOfWork, contexto: TenantContext) =>
          new VerificadorOperadorIdentidad(
            new ExigirOperador({ unidadDeTrabajo, contexto, tenants: new TenantRepositorioTypeOrm(unidadDeTrabajo, contexto), tenantOperador }),
            contexto,
          ),
        inject: [TypeOrmUnitOfWork, TENANT_CONTEXT],
      },
    });
    // La misma referencia en AppModule y PersonasModule: una sola instancia de CatalogosModule (su Redis y su cola).
    const catalogosModulo = CatalogosModule.register({
      redisUrl: seguridad.redisUrl,
      verificadorOperador: {
        useFactory: (unidadDeTrabajo: TypeOrmUnitOfWork, contexto: TenantContext) =>
          new VerificadorOperadorOrg(
            new ExigirOperador({ unidadDeTrabajo, contexto, tenants: new TenantRepositorioTypeOrm(unidadDeTrabajo, contexto), tenantOperador }),
          ),
        inject: [TypeOrmUnitOfWork, TENANT_CONTEXT],
      },
      // Spec 31: un tipo de documento usado por personas no se borra de TIPO_DOC_IDENTIDAD.
      verificadoresReferencias: {
        useFactory: (unidadDeTrabajo: TypeOrmUnitOfWork, contexto: TenantContext) => [new VerificadorReferenciasPer(unidadDeTrabajo, contexto)],
        inject: [TypeOrmUnitOfWork, TENANT_CONTEXT],
      },
      imports: [parametros],
      parametrosCalendario: {
        useFactory: (parametroPort: ParametroPort) => new ParametrosCalendarioCfg(parametroPort),
        inject: [PARAMETRO_PORT],
      },
    });
    // Spec 37: la misma referencia en AppModule y PersonasModule (evidencia de consentimientos): un solo Redis y una cola.
    // Spec 33: cada producto registra el autorizador de su entidad. Spec 83: el sitio público (CMS_SITIO). Spec 84: las
    // imágenes de una página (CMS_PAGINA). Spec 64: el documento de identidad del titular de una solicitud ARCO.
    const archivosModulo = ArchivosModule.register({
      redisUrl: seguridad.redisUrl,
      supabase: { url: seguridad.supabaseUrl, secretKey: seguridad.invitaciones.supabaseSecretKey },
      bucket: archivos.bucket,
      autorizadores: {
        useFactory: (unidadDeTrabajo: TypeOrmUnitOfWork, contexto: TenantContext, resolverPermisos: ResolverPermisos) => [
          crearAutorizadorSitio(unidadDeTrabajo, contexto, resolverPermisos),
          crearAutorizadorPagina(unidadDeTrabajo, contexto, resolverPermisos),
          crearAutorizadorSolicitudArco(unidadDeTrabajo, contexto, resolverPermisos),
        ],
        inject: [TypeOrmUnitOfWork, TENANT_CONTEXT, ResolverPermisos],
      },
    });
    // Spec 42: la misma referencia en AppModule y NotificacionesModule (persona y consentimiento del destinatario).
    const personasModulo = PersonasModule.register({ imports: [catalogosModulo, identidadModulo, archivosModulo] });
    // Spec 49: la misma referencia en AppModule y ComprobantesModule (ConsultarEmpresa, la bóveda).
    // Spec 17d: el logo de la empresa se valida sobre ARC.
    const orgModulo = OrgModule.register({
      imports: [identidadModulo, archivosModulo],
      padronRuc: {
        provide: PADRON_RUC,
        useFactory: (identidadPort: IdentidadPort) => new PadronRucIdentidad(identidadPort),
        inject: [IDENTIDAD],
      },
      validadorLogo: {
        provide: VALIDADOR_LOGO_PORT,
        useFactory: (archivos: ArchivoPort) => new ValidadorLogoArchivos(archivos),
        inject: [ARCHIVO_PORT],
      },
    });
    const secretosModulo = SecretosModule.register({ claves: clavesMaestras });
    // Spec 51: la misma referencia en AppModule y ComprobantesModule (numeración y series activas de la emisión).
    const correlativosModulo = CorrelativosModule.register();
    // Spec 59: la misma referencia en AppModule y ComprobantesModule (NOTIFICACION_PORT para el reenvío del comprobante).
    const notificacionesModulo = NotificacionesModule.register({ entorno: notificaciones, dataSource, imports: [personasModulo] });
    // Spec 53: archivosModulo guarda y firma la representación impresa. Spec 59: notificacionesModulo la entrega.
    // Spec 57: el reenvío del monitor encola en fe-envios. Spec 68: la cancelación ARCO cuenta sus comprobantes.
    const comprobantesModulo = ComprobantesModule.register({
      imports: [orgModulo, catalogosModulo, secretosModulo, parametros, correlativosModulo, archivosModulo, notificacionesModulo],
      entorno: facturacion,
      redisUrl: seguridad.redisUrl,
    });
    return {
      module: AppModule,
      imports: [
        KernelInfraModule.register({ dataSource, validator }),
        ...(observabilidad ? [ObservabilidadModule.register(observabilidad)] : []),
        orgModulo,
        SeguridadModule.register({ ...seguridad, dataSource, tenantOperador }),
        parametros,
        correlativosModulo,
        catalogosModulo,
        EventosModule.registrarApi({ dataSource, redisUrl: seguridad.redisUrl, reintentos: reintentosEventos, esquemas: esquemasDeEventos }),
        AuditoriaModule.registrarApi(),
        // Spec 63: /v1/aud/incidentes, solo para el tenant operador; razón social y RUC de los afectados desde org.
        AuditoriaModule.registrarIncidentesApi({
          verificadorOperador: {
            useFactory: (unidadDeTrabajo: TypeOrmUnitOfWork, contexto: TenantContext) =>
              new VerificadorOperadorIncidentes(
                new ExigirOperador({ unidadDeTrabajo, contexto, tenants: new TenantRepositorioTypeOrm(unidadDeTrabajo, contexto), tenantOperador }),
                contexto,
              ),
            inject: [TypeOrmUnitOfWork, TENANT_CONTEXT],
          },
          datosTenantsAfectados: { useFactory: () => new DatosTenantsAfectadosOrg(new ConsultaTenantsTypeOrm(dataSource)) },
        }),
        // Spec 64: /v1/aud/arco. Documento en ARC, titular en PER, plazos en CFG y días hábiles en CAT.
        // Spec 65: aporte de PER, compilado en ARC y correos al titular por NOT.
        // Spec 68: la cancelación anonimiza en PER y NOT y cuenta lo que FE conserva.
        AuditoriaModule.registrarArcoApi({
          imports: [archivosModulo, personasModulo, parametros, catalogosModulo, notificacionesModulo, comprobantesModulo],
          documentoIdentidad: { useFactory: (archivos: ArchivoPort) => new DocumentoIdentidadArchivos(archivos), inject: [ARCHIVO_PORT] },
          titularPersona: { useFactory: (personas: PersonaPort) => new TitularPersonaPersonas(personas), inject: [PERSONA_PORT] },
          plazos: { useFactory: (parametroPort: ParametroPort) => new PlazosArcoParametros(parametroPort), inject: [PARAMETRO_PORT] },
          calendario: {
            useFactory: (calendario: CalendarioPort, unidadDeTrabajo: TypeOrmUnitOfWork, contexto: TenantContext) =>
              new CalendarioArcoCatalogos(calendario, unidadDeTrabajo, contexto),
            inject: [CALENDARIO_PORT, TypeOrmUnitOfWork, TENANT_CONTEXT],
          },
          aportantes: {
            useFactory: (personas: PersonaPort, consentimientos: ConsentimientoPort) => [new AportantePersonas(personas, consentimientos)],
            inject: [PERSONA_PORT, CONSENTIMIENTO_PORT],
          },
          almacenCompilado: { useFactory: (archivos: ArchivoSistemaPort) => new AlmacenCompiladoArchivos(archivos), inject: [ARCHIVO_SISTEMA_PORT] },
          correoTitular: { useFactory: (notificacionPort: NotificacionPort) => new CorreoTitularNotificaciones(notificacionPort), inject: [NOTIFICACION_PORT] },
          ejecutoresCancelacion: {
            useFactory: (personas: PersonaPort, mensajes: AnonimizacionMensajesPort, conteo: ConteoComprobantesPort) => [
              new EjecutorCancelacionPersonas(personas),
              new EjecutorCancelacionNotificaciones(mensajes),
              new EjecutorCancelacionComprobantes(conteo),
            ],
            inject: [PERSONA_PORT, ANONIMIZACION_MENSAJES_PORT, CONTEO_COMPROBANTES_PORT],
          },
        }),
        identidadModulo,
        personasModulo,
        archivosModulo,
        // Spec 41: la bóveda de secretos; FE la usa desde el spec 49, PAG y NOT la integran en sus specs.
        secretosModulo,
        comprobantesModulo,
        // Spec 42: NotificacionPort en proceso y el webhook de Resend.
        notificacionesModulo,
        // Spec 80: /v1/rep. Usa ResolverPermisos y ALCANCE_ACTOR de SeguridadModule y AUDITORIA de AuditoriaModule.
        ReportesModule.registrarApi(),
        // Spec 83: /v1/cms. Marca sobre ARC y dominios base en CFG; la verificación DNS periódica corre en el worker.
        // Spec 84h: «Ubicar en el mapa» con Nominatim, caché y turno en el mismo Redis.
        CmsModule.registrarApi({
          dataSource,
          imports: [parametros, archivosModulo],
          redisUrl: seguridad.redisUrl,
          geocodificacion: { contacto: geocodificacionContacto },
        }),
        // Spec 132: /v1/edge y el canal Socket.IO de los agentes locales, repartido entre réplicas por el mismo Redis.
        EdgeModule.registrarApi({ dataSource, redisUrl: seguridad.redisUrl }),
      ],
      // Fallidos, el catálogo de eventos y org viven aquí y no en sus libs: cruzan componentes que PL-10 no deja importar
      // (org no puede usar @Permiso de seguridad).
      controllers: [
        SaludController,
        FallidosController,
        CatalogoController,
        AltaTenantController,
        ConsolaTenantsController,
        EmpresasController,
        SucursalesController,
        UnidadesController,
      ],
      providers: [
        // Spec 21: los errores sin filtro propio de su lib responden sin detalle y los 5xx se reportan (Sentry).
        {
          provide: APP_FILTER,
          useFactory: (reportador?: ReportadorErrores) => new HttpExceptionFilter(reportador ?? REPORTADOR_SIN_ENVIO),
          inject: [{ token: REPORTADOR_ERRORES, optional: true }],
        },
        {
          provide: ConsolaTenants,
          useFactory: (unidadDeTrabajo: TypeOrmUnitOfWork, contexto: TenantContext, cambiarEstadoTenant: CambiarEstadoTenant, archivos: ArchivoPort) =>
            new ConsolaTenants({
              exigirOperador: new ExigirOperador({ unidadDeTrabajo, contexto, tenants: new TenantRepositorioTypeOrm(unidadDeTrabajo, contexto), tenantOperador }),
              consulta: new ConsultaTenantsTypeOrm(dataSource),
              cambiarEstadoTenant,
              logos: new UrlLogoEmpresaArchivos(contexto, archivos),
            }),
          inject: [TypeOrmUnitOfWork, TENANT_CONTEXT, CambiarEstadoTenant, ARCHIVO_PORT],
        },
        {
          provide: AltaTenant,
          useFactory: (
            unidadDeTrabajo: TypeOrmUnitOfWork,
            contexto: TenantContext,
            ids: IdGenerator,
            reloj: Clock,
            parametros: ParametroPort,
            crearTenant: CrearTenant,
            gestionarSuscripcion: GestionarSuscripcion,
            registrarEmpresa: RegistrarEmpresa,
            sembrarSeries: SembrarSeriesIniciales,
            invitarPropietario: InvitarPropietario,
          ) =>
            new AltaTenant({
              unidadDeTrabajo,
              contexto,
              ids,
              reloj,
              tenants: new TenantRepositorioTypeOrm(unidadDeTrabajo, contexto),
              tenantsPorCodigo: new TenantsPorCodigoTypeOrm(dataSource),
              parametros,
              crearTenant,
              gestionarSuscripcion,
              registrarEmpresa,
              sembrarSeries,
              invitarPropietario,
              tenantOperador,
            }),
          inject: [
            TypeOrmUnitOfWork,
            TENANT_CONTEXT,
            ID_GENERATOR,
            CLOCK,
            PARAMETRO_PORT,
            CrearTenant,
            GestionarSuscripcion,
            RegistrarEmpresa,
            SembrarSeriesIniciales,
            InvitarPropietario,
          ],
        },
      ],
    };
  }
}
