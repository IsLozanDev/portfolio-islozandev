import type { AuditoriaPort } from '@vitrina/plataforma/auditoria';
import type { AggregateRoot, Clock, EventPublisher, IdGenerator, TenantContext, UnitOfWork } from '@vitrina/plataforma/kernel';
import type { ArchivosMarca } from './ports/archivos-marca.js';
import type { DominiosBase } from './ports/dominios-base.js';
import type { LecturaPublica } from './ports/lectura-publica.js';
import type { NombresProductos } from './ports/nombres-productos.js';
import type { ProveedorDominios } from './ports/proveedor-dominios.js';
import type { RepositorioDominios } from './ports/repositorio-dominios.js';
import type { RepositorioSitios } from './ports/repositorio-sitios.js';
import type { ResolutorDns } from './ports/resolutor-dns.js';
import type { SuscripcionesLectura } from './ports/suscripciones-lectura.js';

export interface DependenciasCms {
  unidadDeTrabajo: UnitOfWork;
  contexto: TenantContext;
  reloj: Clock;
  ids: IdGenerator;
  publicador: EventPublisher;
  auditoria: Pick<AuditoriaPort, 'registrar'>;
  sitios: RepositorioSitios;
  dominios: RepositorioDominios;
  dominiosBase: DominiosBase;
  suscripciones: SuscripcionesLectura;
  nombresProductos: NombresProductos;
  archivosMarca: ArchivosMarca;
  lecturaPublica: LecturaPublica;
  proveedorDominios: ProveedorDominios;
  resolutorDns: ResolutorDns;
}

/** Entidad y acciones de auditoría del CMS (formato producto.recurso.accion). */
export const ENTIDAD_AUDITADA_SITIO = 'cms_sitio';
export const ENTIDAD_AUDITADA_DOMINIO = 'cms_dominio';
export const ACCIONES_CMS = {
  crearSitio: 'cms.sitio.crear',
  cambiarMarca: 'cms.marca.cambiar',
  registrarDominio: 'cms.dominio.registrar',
  verificarDominio: 'cms.dominio.verificar',
  retirarDominio: 'cms.dominio.retirar',
} as const;

/** El usuario del token; las tareas del sistema no crean ni editan sitios. */
export function actorDe(contexto: TenantContext): string {
  const { actorId } = contexto.current();
  if (!actorId) throw new Error('La operación exige un usuario en el contexto');
  return actorId;
}

/** Publica en el outbox, dentro de la transacción activa, los eventos pendientes de los agregados. */
export async function publicarEventos(publicador: EventPublisher, ...agregados: AggregateRoot[]): Promise<void> {
  for (const agregado of agregados) {
    for (const evento of agregado.pullEvents()) await publicador.publish(evento);
  }
}
