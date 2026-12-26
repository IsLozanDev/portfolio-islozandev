import type { TenantContext } from '@vitrina/plataforma/kernel';
import type { TypeOrmUnitOfWork } from '@vitrina/plataforma/kernel-infra';
import type { RepositorioCancelacionArco } from '../../application/ports/cancelacion-arco.port.js';
import type { EjecucionCancelacion, ResultadoCancelacion } from '../../domain/arco/cancelacion-arco.js';
import { CancelacionArcoEntidad, type FilaCancelacionArco } from './entidades-arco.js';

/** aud.cancelacion_arco sobre el EntityManager de la transacción activa; la RLS lo limita al tenant del contexto. */
export class RepositorioCancelacionArcoTypeOrm implements RepositorioCancelacionArco {
  constructor(
    private readonly unidadDeTrabajo: TypeOrmUnitOfWork,
    private readonly contexto: TenantContext,
  ) {}

  async deSolicitud(solicitudId: string): Promise<EjecucionCancelacion[]> {
    const filas = await this.unidadDeTrabajo.manager
      .getRepository(CancelacionArcoEntidad)
      .find({ where: { solicitudId, tenantId: this.tenantId }, order: { ejecutor: 'ASC' } });
    return filas.map(ejecucionDesdeFila);
  }

  async guardar(ejecucion: EjecucionCancelacion): Promise<void> {
    await this.unidadDeTrabajo.manager.getRepository(CancelacionArcoEntidad).save({ ...ejecucion, tenantId: this.tenantId });
  }

  private get tenantId(): string {
    return this.contexto.current().tenantId;
  }
}

/** El CHECK de aud.cancelacion_arco garantiza el resultado. */
function ejecucionDesdeFila(fila: FilaCancelacionArco): EjecucionCancelacion {
  return {
    solicitudId: fila.solicitudId,
    ejecutor: fila.ejecutor,
    resultado: fila.resultado as ResultadoCancelacion,
    detalle: fila.detalle,
    ejecutadoEn: fila.ejecutadoEn,
    intentos: Number(fila.intentos),
  };
}
