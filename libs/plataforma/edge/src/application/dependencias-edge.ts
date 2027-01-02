import type { AuditoriaPort } from '@vitrina/plataforma/auditoria';
import type { AggregateRoot, Clock, EventPublisher, IdGenerator, TenantContext, UnitOfWork } from '@vitrina/plataforma/kernel';
import type { CanalAgentes } from './ports/canal-agentes.js';
import type { LecturaSinTenant } from './ports/lectura-sin-tenant.js';
import type { PresenciaAgentes } from './ports/presencia-agentes.js';
import type { RegistroEdge } from './ports/registro-edge.js';
import type { RepositorioAgentes } from './ports/repositorio-agentes.js';
import type { RepositorioCodigos } from './ports/repositorio-codigos.js';
import type { SucursalesLectura } from './ports/sucursales-lectura.js';
import type { TokensUsados } from './ports/tokens-usados.js';
import type { VerificadorTokenAgente } from './ports/verificador-token-agente.js';

export interface DependenciasEdge {
  unidadDeTrabajo: UnitOfWork;
  contexto: TenantContext;
  reloj: Clock;
  ids: IdGenerator;
  publicador: EventPublisher;
  auditoria: Pick<AuditoriaPort, 'registrar'>;
  agentes: RepositorioAgentes;
  codigos: RepositorioCodigos;
  sucursales: SucursalesLectura;
  lecturaSinTenant: LecturaSinTenant;
  presencia: PresenciaAgentes;
  tokensUsados: TokensUsados;
  verificadorToken: VerificadorTokenAgente;
  canal: CanalAgentes;
  registro: RegistroEdge;
}

/** Entidades y acciones de auditoría de TR-EDGE (formato producto.recurso.accion). */
export const ENTIDAD_AUDITADA_AGENTE = 'edge_agente';
export const ENTIDAD_AUDITADA_CODIGO = 'edge_codigo_activacion';
export const ACCIONES_EDGE = {
  generarCodigo: 'edge.codigo.generar',
  enrolar: 'edge.agente.enrolar',
  revocar: 'edge.agente.revocar',
} as const;

/** El usuario y la sucursal activa: los dejan la autenticación y `@Permiso`. */
export function actorEnSucursal(contexto: TenantContext): { tenantId: string; sucursalId: string; actor: string } {
  const { tenantId, branchId, actorId } = contexto.current();
  if (!branchId || !actorId) throw new Error('La operación exige un usuario y una sucursal en el contexto');
  return { tenantId, sucursalId: branchId, actor: actorId };
}

/** Publica en el outbox, dentro de la transacción activa, los eventos pendientes del agregado. */
export async function publicarEventos(publicador: EventPublisher, agregado: AggregateRoot): Promise<void> {
  for (const evento of agregado.pullEvents()) await publicador.publish(evento);
}
