export { advertenciasDelPadron, CONDICION_HABIDO, ESTADO_ACTIVO, type SituacionContribuyente } from './domain/advertencias-padron.js';
export { DIAS_AVISO, type AvisoVencimiento, type DiasAviso } from './domain/aviso-vencimiento.js';
export { CodigoTenant } from './domain/codigo-tenant.js';
export { exigirCupo, topeSucursales, type CupoSucursales } from './domain/cupo-sucursales.js';
export { diasEntre, fechaCalendarioDe, sumarDias, ZONA_VENCIMIENTOS, type FechaCalendario } from './domain/fecha-calendario.js';
export { Empresa, type DatosEmpresa, type EmpresaProps, type LogoEdicion } from './domain/empresa.js';
export {
  CorreoInvalidoError,
  LogoInvalidoError,
  SitioWebInvalidoError,
  TelefonoInvalidoError,
} from './domain/errores.js';
export {
  CATEGORIA_LOGO,
  ENTIDAD_ARCHIVO_EMPRESA,
  MOTIVOS_LOGO_INVALIDO,
  type MotivoLogoInvalido,
} from './domain/logo.js';
export { Sucursal, type DatosSucursal, type SucursalProps } from './domain/sucursal.js';
export { PERMISOS_ORG } from './domain/permisos-org.js';
export { debeSuspenderse, MOTIVO_FIN_DE_GRACIA } from './domain/regla-gracia.js';
export {
  ESTADOS_SUSCRIPCION,
  PLANES,
  PRODUCTOS,
  Suscripcion,
  type DatosSuscripcion,
  type EstadoSuscripcion,
  type Plan,
  type ProductoCodigo,
  type SuscripcionProps,
  type UsoActual,
} from './domain/suscripcion.js';
export {
  ESTADOS_TENANT,
  TRANSICIONES,
  Tenant,
  type CambioEstadoTenant,
  type EstadoTenant,
  type TenantProps,
} from './domain/tenant.js';
export {
  TIPOS_UNIDAD,
  UnidadOperativa,
  type Atributos,
  type DatosUnidad,
  type TipoUnidad,
  type UnidadProps,
} from './domain/unidad-operativa.js';
export {
  CodigoEstablecimiento,
  CorreoEmpresa,
  formatoTelefono,
  Ruc,
  SitioWeb,
  Telefono,
  Ubigeo,
} from './domain/valores.js';
export type {
  RepositorioEmpresas,
  RepositorioSucursales,
  RepositorioSuscripciones,
  RepositorioTenants,
  RepositorioUnidades,
} from './application/ports/repositorios.js';
export { DECLARACIONES_ORG, registrarEsquemasOrg } from './infrastructure/event-schemas.js';
export { CrearTenant, type CrearTenantComando } from './application/crear-tenant.js';
export {
  EditarEmpresa,
  RegistrarEmpresa,
  type EditarEmpresaComando,
  type EmpresaRegistrada,
  type EmpresaRepos,
  type RegistrarEmpresaComando,
} from './application/empresa.casos-de-uso.js';
export type { DatosPadron, PadronRucPort } from './application/ports/padron-ruc.port.js';
export { PadronRucNulo } from './infrastructure/padron-ruc.nulo.js';
export {
  VALIDADOR_LOGO_PORT,
  type ResultadoValidacionLogo,
  type ValidadorLogoPort,
} from './application/ports/validador-logo.port.js';
export { ValidadorLogoRechazaTodo } from './infrastructure/validador-logo.rechaza-todo.js';
export {
  EditarSucursal,
  InactivarSucursal,
  MarcarSucursalPrincipal,
  RegistrarSucursal,
  type EditarSucursalComando,
  type RegistrarSucursalComando,
  type SucursalRepos,
} from './application/sucursal.casos-de-uso.js';
export {
  EditarUnidad,
  InactivarUnidad,
  RegistrarUnidad,
  type EditarUnidadComando,
  type RegistrarUnidadComando,
  type UnidadRepos,
} from './application/unidad.casos-de-uso.js';
export {
  ConsultarEmpresa,
  ConsultarSucursal,
  ConsultarUnidad,
  ListarEmpresas,
  ListarSucursales,
  ListarUnidades,
  type DependenciasLecturaOrganizacion,
} from './application/lecturas-organizacion.js';
export type {
  EmpresaListada,
  FiltroEmpresas,
  FiltroSucursales,
  FiltroUnidades,
  LecturaOrganizacion,
  Listado,
  Pagina,
  SucursalListada,
  UnidadListada,
} from './application/ports/lectura-organizacion.js';
export { LecturaOrganizacionTypeOrm } from './infrastructure/typeorm/lectura-organizacion.typeorm.js';
export { exigirVersion, VersionObsoletaError } from './application/version-obsoleta.js';
export {
  CambiarEstadoTenant,
  GestionarSuscripcion,
  type CambiarEstadoTenantComando,
  type GestionarSuscripcionComando,
} from './application/tenant.casos-de-uso.js';
export {
  ProcesarVencimientosTenant,
  RevisarVencimientos,
  type DependenciasVencimiento,
  type ResultadoTenant,
  type ResultadoVencimientos,
} from './application/vencimientos.js';
export type {
  DiasGracia,
  Informar,
  RepositorioAvisos,
  SuscripcionARevisar,
  SuscripcionesARevisar,
} from './application/ports/vencimientos.js';
export { ENTIDADES_ORG } from './infrastructure/typeorm/entidades.js';
export { RepositorioAvisosTypeOrm, SuscripcionesARevisarTypeOrm } from './infrastructure/typeorm/vencimientos.typeorm.js';
export { SuscripcionRepositorioTypeOrm } from './infrastructure/typeorm/suscripcion.repositorio.js';
export { TenantRepositorioTypeOrm } from './infrastructure/typeorm/tenant.repositorio.js';
export type { UsoUsuariosPort } from './application/ports/uso-usuarios.port.js';
export { UsoUsuariosProvisional } from './infrastructure/uso-usuarios.provisional.js';
export { OrgModule, PADRON_RUC, USO_USUARIOS, type OpcionesOrg } from './infrastructure/org.module.js';
