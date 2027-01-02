import type { TenantContext } from '@vitrina/plataforma/kernel';
import type { TypeOrmUnitOfWork } from '@vitrina/plataforma/kernel-infra';
import { IsNull, MoreThan, type Repository } from 'typeorm';
import { CodigoAbiertoALaVezError, type RepositorioCodigos } from '../../application/ports/repositorio-codigos.js';
import type { CodigoActivacion } from '../../domain/codigo-activacion.js';
import { CodigoActivacionEntidad, type FilaCodigoActivacion } from './entidades.js';
import { traducirViolacionUnica } from './violacion-unica.js';

const UN_CODIGO_ABIERTO = 'ux_codigo_abierto';
const ABIERTO = { usadoEn: IsNull(), anuladoEn: IsNull() };

/** edge.codigo_activacion sobre el EntityManager de la transacción activa. Filtra por el tenant además de la RLS (regla 3). */
export class RepositorioCodigosTypeOrm implements RepositorioCodigos {
  constructor(
    private readonly unidadDeTrabajo: TypeOrmUnitOfWork,
    private readonly contexto: TenantContext,
  ) {}

  async anularAbiertos(sucursalId: string, ahora: Date): Promise<void> {
    await this.repositorio.update({ tenantId: this.tenantId, sucursalId, ...ABIERTO }, { anuladoEn: ahora });
  }

  insertar(codigo: CodigoActivacion): Promise<void> {
    return traducirViolacionUnica(() => this.repositorio.insert(codigo), UN_CODIGO_ABIERTO, () => new CodigoAbiertoALaVezError());
  }

  porIdParaCanjear(codigoId: string): Promise<CodigoActivacion | null> {
    return this.repositorio.findOne({ where: { id: codigoId, tenantId: this.tenantId }, lock: { mode: 'pessimistic_write' } });
  }

  async marcarUsado(codigoId: string, agenteId: string, ahora: Date): Promise<boolean> {
    const resultado = await this.repositorio.update(
      { id: codigoId, tenantId: this.tenantId, venceEn: MoreThan(ahora), ...ABIERTO },
      { usadoEn: ahora, agenteId },
    );
    return resultado.affected === 1;
  }

  private get repositorio(): Repository<FilaCodigoActivacion> {
    return this.unidadDeTrabajo.manager.getRepository(CodigoActivacionEntidad);
  }

  private get tenantId(): string {
    return this.contexto.current().tenantId;
  }
}
