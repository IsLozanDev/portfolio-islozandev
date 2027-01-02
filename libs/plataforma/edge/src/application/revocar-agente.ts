import { AgenteNoEncontradoError } from '../domain/errores.js';
import { ACCIONES_EDGE, actorEnSucursal, ENTIDAD_AUDITADA_AGENTE, publicarEventos, type DependenciasEdge } from './dependencias-edge.js';

const EVENTO_CORTE_ERROR = 'edge.corte.error';

/** Revoca un agente de la sucursal activa y corta su conexión. Repetirlo no cambia nada. */
export class RevocarAgente {
  constructor(private readonly dependencias: DependenciasEdge) {}

  async ejecutar(agenteId: string): Promise<void> {
    await this.dependencias.unidadDeTrabajo.run(() => this.revocar(agenteId));
    this.cortarConexion(agenteId);
  }

  private async revocar(agenteId: string): Promise<void> {
    const { contexto, reloj, agentes, publicador, auditoria } = this.dependencias;
    const { sucursalId, actor } = actorEnSucursal(contexto);
    const agente = await agentes.porIdParaCambiar(agenteId, sucursalId);
    if (!agente) throw new AgenteNoEncontradoError();
    if (agente.revocado) return;

    const versionLeida = agente.version;
    agente.revocar(actor, reloj.now());
    await agentes.guardarRevocacion(agente, versionLeida);
    await publicarEventos(publicador, agente);
    await auditoria.registrar({
      accion: ACCIONES_EDGE.revocar,
      entidadTipo: ENTIDAD_AUDITADA_AGENTE,
      entidadId: agente.id,
      antes: { revocado: false },
      despues: { revocado: true, sucursal_id: sucursalId },
    });
  }

  /** Con la transacción ya confirmada. Si falla, la revalidación periódica corta la conexión. */
  private cortarConexion(agenteId: string): void {
    try {
      this.dependencias.canal.desconectarAgente(agenteId);
    } catch (error) {
      this.dependencias.registro.aviso(EVENTO_CORTE_ERROR, { agente_id: agenteId }, error);
    }
  }
}
