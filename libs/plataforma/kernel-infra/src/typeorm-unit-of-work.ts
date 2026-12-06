import { AsyncLocalStorage } from 'node:async_hooks';
import type { DataSource, EntityManager } from 'typeorm';
import { MissingTenantContextError, NoActiveTransactionError, type TenantContext, type TenantScope, type UnitOfWork } from '@vitrina/plataforma/kernel';

// is_local = true equivale a SET LOCAL: el valor muere con la transacción y no queda en la conexión del pool.
const FIJAR_TENANT = "SELECT set_config('app.tenant_id', $1, true)";

export class TypeOrmUnitOfWork implements UnitOfWork {
  private readonly storage = new AsyncLocalStorage<EntityManager>();

  constructor(
    private readonly dataSource: DataSource,
    private readonly tenantContext: TenantContext,
  ) {}

  get manager(): EntityManager {
    const manager = this.storage.getStore();
    if (!manager) throw new NoActiveTransactionError();
    return manager;
  }

  async run<T>(work: () => Promise<T>): Promise<T> {
    if (this.storage.getStore()) return work();

    const { tenantId } = this.tenantContext.current();
    return this.dataSource.transaction(async (manager) => {
      await manager.query(FIJAR_TENANT, [tenantId]);
      return this.storage.run(manager, work);
    });
  }

  /**
   * Corre `work` con el contexto y la RLS de otro tenant (spec 63: un evento de un tenant que escribe en el del
   * operador, o un aviso a los propietarios de un tenant afectado). Sin transacción activa abre la suya; con una
   * activa cambia app.tenant_id dentro de ella y lo devuelve al terminar, así todo se confirma o revierte junto.
   * Conserva actor, ip y traza; no la sucursal, que es del otro tenant.
   */
  async runEnTenant<T>(tenantId: string, work: () => Promise<T>): Promise<T> {
    const alcance: TenantScope = { ...this.alcanceSinSucursal(), tenantId };
    const manager = this.storage.getStore();
    if (!manager) return this.tenantContext.run(alcance, () => this.run(work));

    const tenantAnterior = this.tenantContext.current().tenantId;
    await manager.query(FIJAR_TENANT, [tenantId]);
    try {
      return await this.tenantContext.run(alcance, work);
    } finally {
      await this.restaurarTenant(manager, tenantAnterior);
    }
  }

  /** Si la transacción quedó abortada no se puede restaurar, ni hace falta: se revierte entera. */
  private async restaurarTenant(manager: EntityManager, tenantId: string): Promise<void> {
    await manager.query(FIJAR_TENANT, [tenantId]).catch(() => undefined);
  }

  private alcanceSinSucursal(): Omit<TenantScope, 'tenantId' | 'branchId'> {
    try {
      const { actorId, ip, traceId } = this.tenantContext.current();
      return { actorId, ip, traceId };
    } catch (error) {
      if (error instanceof MissingTenantContextError) return {};
      throw error;
    }
  }
}
