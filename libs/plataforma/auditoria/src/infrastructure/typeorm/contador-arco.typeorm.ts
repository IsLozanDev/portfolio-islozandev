import type { TenantContext } from '@vitrina/plataforma/kernel';
import type { TypeOrmUnitOfWork } from '@vitrina/plataforma/kernel-infra';
import type { ContadorArco } from '../../application/ports/solicitudes-arco.port.js';
import { ContadorArcoEntidad } from './entidades-arco.js';

const PRIMER_VALOR = 0;

/**
 * aud.contador_arco en la transacción activa, como el de incidentes. El UPDATE deja la fila bloqueada hasta el commit
 * (el mismo efecto que FOR UPDATE): dos registros concurrentes del tenant salen uno detrás del otro, y si la
 * transacción se revierte el número vuelve, así que no quedan huecos ni repetidos.
 */
export class ContadorArcoTypeOrm implements ContadorArco {
  constructor(
    private readonly unidadDeTrabajo: TypeOrmUnitOfWork,
    private readonly contexto: TenantContext,
  ) {}

  async siguiente(anio: number): Promise<number> {
    const tenantId = this.contexto.current().tenantId;
    const manager = this.unidadDeTrabajo.manager;
    await manager.createQueryBuilder().insert().into(ContadorArcoEntidad).values({ tenantId, anio, ultimo: PRIMER_VALOR }).orIgnore().execute();
    const resultado = await manager
      .createQueryBuilder()
      .update(ContadorArcoEntidad)
      .set({ ultimo: () => 'ultimo + 1' })
      .where({ tenantId, anio })
      .returning('ultimo')
      .execute();
    const [fila] = resultado.raw as { ultimo: number }[];
    return Number(fila.ultimo);
  }
}
