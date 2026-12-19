import type { TenantContext } from '@vitrina/plataforma/kernel';
import type { TypeOrmUnitOfWork } from '@vitrina/plataforma/kernel-infra';
import type { RepositorioAportesArco } from '../../application/ports/aportes-arco.port.js';
import type { AporteArco, EstadoAporte } from '../../domain/arco/aporte-arco.js';
import { AporteArcoEntidad, type FilaAporteArco } from './entidades-arco.js';

/** aud.aporte_arco sobre el EntityManager de la transacción activa; la RLS lo limita al tenant del contexto. */
export class RepositorioAportesArcoTypeOrm implements RepositorioAportesArco {
  constructor(
    private readonly unidadDeTrabajo: TypeOrmUnitOfWork,
    private readonly contexto: TenantContext,
  ) {}

  async deSolicitud(solicitudId: string): Promise<AporteArco[]> {
    const filas = await this.unidadDeTrabajo.manager
      .getRepository(AporteArcoEntidad)
      .find({ where: { solicitudId, tenantId: this.tenantId }, order: { aportante: 'ASC' } });
    return filas.map(aporteDesdeFila);
  }

  async guardar(aporte: AporteArco): Promise<void> {
    await this.unidadDeTrabajo.manager.getRepository(AporteArcoEntidad).save({ ...aporte, tenantId: this.tenantId });
  }

  private get tenantId(): string {
    return this.contexto.current().tenantId;
  }
}

/** El CHECK de aud.aporte_arco garantiza el estado. */
function aporteDesdeFila(fila: FilaAporteArco): AporteArco {
  return {
    solicitudId: fila.solicitudId,
    aportante: fila.aportante,
    estado: fila.estado as EstadoAporte,
    datos: fila.datos,
    aportadoEn: fila.aportadoEn,
    intentos: Number(fila.intentos),
  };
}
