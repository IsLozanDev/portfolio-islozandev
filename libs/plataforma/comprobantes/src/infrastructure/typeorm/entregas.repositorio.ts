import type { TenantContext } from '@vitrina/plataforma/kernel';
import type { TypeOrmUnitOfWork } from '@vitrina/plataforma/kernel-infra';
import type { EntityManager } from 'typeorm';
import type { RepositorioEntregas } from '../../application/ports/repositorio-entregas.js';
import type { Entrega, OrigenEntrega } from '../../domain/entrega/entrega.js';
import { EntregaEntidad, type FilaEntrega } from './entidades-entrega.js';

/** fe.entrega sobre el EntityManager de la transacción activa; filtra por tenant además de la RLS. */
export class RepositorioEntregasTypeOrm implements RepositorioEntregas {
  constructor(
    private readonly unidadDeTrabajo: TypeOrmUnitOfWork,
    private readonly contexto: TenantContext,
  ) {}

  /**
   * `ON CONFLICT DO NOTHING` sobre (tenant_id, mensaje_id): un error de clave única abortaría la transacción del evento
   * o del pedido. Se relee por el mensaje y se devuelve la que quedó.
   */
  async registrar(entrega: Entrega): Promise<Entrega> {
    await this.manager
      .getRepository(EntregaEntidad)
      .createQueryBuilder()
      .insert()
      .values({ ...entrega, tenantId: this.tenantId })
      .orIgnore()
      .updateEntity(false)
      .execute();
    const guardada = await this.manager.getRepository(EntregaEntidad).findOneBy({ tenantId: this.tenantId, mensajeId: entrega.mensajeId });
    return guardada ? entregaDesdeFila(guardada) : entrega;
  }

  private get tenantId(): string {
    return this.contexto.current().tenantId;
  }

  private get manager(): EntityManager {
    return this.unidadDeTrabajo.manager;
  }
}

/** El CHECK de fe.entrega.origen garantiza que es de la lista. */
function entregaDesdeFila(fila: FilaEntrega): Entrega {
  return {
    id: fila.id,
    comprobanteId: fila.comprobanteId,
    mensajeId: fila.mensajeId,
    origen: fila.origen as OrigenEntrega,
    destinoHash: fila.destinoHash,
    conXml: fila.conXml,
    solicitadoPor: fila.solicitadoPor,
    creadoEn: fila.creadoEn,
  };
}
