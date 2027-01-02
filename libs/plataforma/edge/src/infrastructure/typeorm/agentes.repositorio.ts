import { ConflictError, type TenantContext } from '@vitrina/plataforma/kernel';
import type { TypeOrmUnitOfWork } from '@vitrina/plataforma/kernel-infra';
import { IsNull, type Repository } from 'typeorm';
import type { DatosConexion, RepositorioAgentes } from '../../application/ports/repositorio-agentes.js';
import { Agente } from '../../domain/agente.js';
import { LlaveInvalidaError } from '../../domain/errores.js';
import { AgenteEntidad, type FilaAgente } from './entidades.js';
import { traducirViolacionUnica } from './violacion-unica.js';

const LLAVE_UNICA = 'agente_huella_llave_key';

/** edge.agente sobre el EntityManager de la transacción activa. Filtra por el tenant del contexto además de la RLS (regla 3). */
export class RepositorioAgentesTypeOrm implements RepositorioAgentes {
  constructor(
    private readonly unidadDeTrabajo: TypeOrmUnitOfWork,
    private readonly contexto: TenantContext,
  ) {}

  async porId(agenteId: string): Promise<Agente | null> {
    const fila = await this.repositorio.findOneBy({ id: agenteId, tenantId: this.tenantId });
    return fila && agenteDesdeFila(fila);
  }

  async porIdParaCambiar(agenteId: string, sucursalId: string): Promise<Agente | null> {
    const fila = await this.repositorio.findOne({ where: { id: agenteId, sucursalId, tenantId: this.tenantId }, lock: { mode: 'pessimistic_write' } });
    return fila && agenteDesdeFila(fila);
  }

  async deSucursal(sucursalId: string): Promise<Agente[]> {
    const filas = await this.repositorio
      .createQueryBuilder('agente')
      .where('agente.tenantId = :tenantId AND agente.sucursalId = :sucursalId', { tenantId: this.tenantId, sucursalId })
      .orderBy('agente.revocadoEn IS NOT NULL')
      .addOrderBy('agente.enroladoEn', 'DESC')
      .getMany();
    return filas.map(agenteDesdeFila);
  }

  insertar(agente: Agente): Promise<void> {
    const fila: FilaAgente = { id: agente.id, version: String(agente.version), ...agente.datos };
    return traducirViolacionUnica(() => this.repositorio.insert(fila), LLAVE_UNICA, () => new LlaveInvalidaError());
  }

  async guardarRevocacion(agente: Agente, versionEsperada: number): Promise<void> {
    const { revocadoEn, revocadoPor } = agente.datos;
    const resultado = await this.repositorio.update(
      { id: agente.id, tenantId: this.tenantId, version: String(versionEsperada) },
      { revocadoEn, revocadoPor, version: String(agente.version) },
    );
    if (resultado.affected !== 1) throw new ConflictError('El agente cambió desde que se leyó');
  }

  async anotarConexion(agenteId: string, datos: DatosConexion, ahora: Date): Promise<boolean> {
    const resultado = await this.repositorio.update({ id: agenteId, tenantId: this.tenantId, revocadoEn: IsNull() }, { ...datos, ultimaConexionEn: ahora });
    return resultado.affected === 1;
  }

  async anotarDesconexion(agenteId: string, ahora: Date): Promise<void> {
    await this.repositorio.update({ id: agenteId, tenantId: this.tenantId }, { ultimaConexionEn: ahora });
  }

  private get repositorio(): Repository<FilaAgente> {
    return this.unidadDeTrabajo.manager.getRepository(AgenteEntidad);
  }

  private get tenantId(): string {
    return this.contexto.current().tenantId;
  }
}

function agenteDesdeFila({ id, version, ...props }: FilaAgente): Agente {
  return Agente.reconstituir(id, Number(version), props);
}
