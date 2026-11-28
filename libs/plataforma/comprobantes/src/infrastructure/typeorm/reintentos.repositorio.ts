import { ConflictError, type TenantContext } from '@vitrina/plataforma/kernel';
import type { TypeOrmUnitOfWork } from '@vitrina/plataforma/kernel-infra';
import type { EntityManager } from 'typeorm';
import type { ReintentoDebido, RepositorioReintentos } from '../../application/ports/repositorio-reintentos.js';
import type { ResultadoReintentable } from '../../domain/reintento/calendario-reintentos.js';
import { ReintentoEnvio, type EstadoReintento } from '../../domain/reintento/reintento-envio.js';
import { ReintentoEnvioEntidad, type FilaReintentoEnvio } from './entidades-reintento.js';
import type { ReintentosEntreTenantsSql } from './reintentos-entre-tenants.sql.js';

/** La fila va con la RLS del tenant de la transacción; las lecturas del barrido cruzan tenants. */
export class RepositorioReintentosTypeOrm implements RepositorioReintentos {
  constructor(
    private readonly unidadDeTrabajo: TypeOrmUnitOfWork,
    private readonly contexto: TenantContext,
    private readonly entreTenants: Pick<ReintentosEntreTenantsSql, 'debidos' | 'porAlertar'>,
  ) {}

  async porComprobante(comprobanteId: string): Promise<ReintentoEnvio | null> {
    const fila = await this.manager.getRepository(ReintentoEnvioEntidad).findOneBy({ comprobanteId, tenantId: this.tenantId });
    return fila ? reintentoDesdeFila(fila) : null;
  }

  async guardar(reintento: ReintentoEnvio, versionLeida: number | null): Promise<void> {
    const guardadas = versionLeida === null ? await this.insertar(reintento) : await this.actualizar(reintento, versionLeida);
    if (guardadas !== 1) throw new ConflictError('Otra operación cambió el reintento de envío; se reintenta');
  }

  debidos(ahora: Date, limite: number): Promise<ReintentoDebido[]> {
    return this.entreTenants.debidos(ahora, limite);
  }

  porAlertar(ahora: Date, limite: number): Promise<ReintentoDebido[]> {
    return this.entreTenants.porAlertar(ahora, limite);
  }

  /** `ON CONFLICT DO NOTHING`: un error de clave única abortaría la transacción del envío. */
  private async insertar(reintento: ReintentoEnvio): Promise<number> {
    const resultado = await this.manager
      .getRepository(ReintentoEnvioEntidad)
      .createQueryBuilder()
      .insert()
      .values({ ...reintento.datos, tenantId: this.tenantId })
      .orIgnore()
      .returning('comprobante_id')
      .execute();
    return (resultado.raw as unknown[]).length;
  }

  private async actualizar(reintento: ReintentoEnvio, versionLeida: number): Promise<number> {
    const { estado, intentos, ultimoResultado, proximoIntentoEn, vencido, alertadoEn, version, modificadoEn } = reintento.datos;
    const resultado = await this.manager
      .getRepository(ReintentoEnvioEntidad)
      .update(
        { comprobanteId: reintento.datos.comprobanteId, tenantId: this.tenantId, version: versionLeida },
        { estado, intentos, ultimoResultado, proximoIntentoEn, vencido, alertadoEn, version, modificadoEn },
      );
    return resultado.affected ?? 0;
  }

  private get tenantId(): string {
    return this.contexto.current().tenantId;
  }

  private get manager(): EntityManager {
    return this.unidadDeTrabajo.manager;
  }
}

/** Los CHECK de fe.reintento_envio garantizan el estado y el resultado. */
function reintentoDesdeFila(fila: FilaReintentoEnvio): ReintentoEnvio {
  return ReintentoEnvio.reconstituir({
    ...fila,
    estado: fila.estado as EstadoReintento,
    ultimoResultado: fila.ultimoResultado as ResultadoReintentable,
    intentos: Number(fila.intentos),
  });
}
