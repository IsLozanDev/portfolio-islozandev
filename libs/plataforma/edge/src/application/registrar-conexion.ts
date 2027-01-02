import { motivoDeCorte, type ConexionAutenticada, type MotivoCorte } from './autenticar-conexion.js';
import type { DependenciasEdge } from './dependencias-edge.js';
import { RESULTADOS_RENOVACION } from './ports/presencia-agentes.js';

const EVENTOS_CONEXION = {
  conectado: 'edge.agente.conectado',
  desconectado: 'edge.agente.desconectado',
  reemplazada: 'edge.conexion.reemplazada',
  cortada: 'edge.conexion.cortada',
  error: 'edge.conexion.error',
} as const;
const MOTIVO_REVOCADO: MotivoCorte = 'AGENTE_REVOCADO';

/**
 * Vida de una conexión ya autenticada. Ningún método lanza: los llama el canal, sin nadie que atienda el error. Un fallo
 * de Redis o de la base se anota y la conexión sigue; la próxima renovación o revalidación lo corrige.
 */
export class RegistrarConexion {
  constructor(private readonly dependencias: DependenciasEdge) {}

  /** Si el agente ya tenía otra conexión, queda esta. */
  async abrir(conexion: ConexionAutenticada, conexionId: string): Promise<void> {
    const { presencia, canal, agentes, reloj, registro } = this.dependencias;
    await this.sinLanzar(conexion, async () => {
      const anterior = await presencia.tomar(conexion.agenteId, conexionId);
      if (!anterior) return;
      canal.desconectarConexion(anterior);
      registro.info(EVENTOS_CONEXION.reemplazada, { agente_id: conexion.agenteId });
    });
    await this.sinLanzar(conexion, async () => {
      const vigente = await this.enTenant(conexion, () => agentes.anotarConexion(conexion.agenteId, conexion.datos, reloj.now()));
      // Se revocó entre la autenticación y este punto, cuando el corte todavía no encontraba la conexión.
      if (!vigente) return this.cortar(conexion, conexionId, MOTIVO_REVOCADO);
      registro.info(EVENTOS_CONEXION.conectado, { agente_id: conexion.agenteId, version_agente: conexion.datos.versionAgente });
    });
  }

  async renovar(conexion: ConexionAutenticada, conexionId: string): Promise<void> {
    const { presencia, canal, registro } = this.dependencias;
    await this.sinLanzar(conexion, async () => {
      if ((await presencia.renovar(conexion.agenteId, conexionId)) === RESULTADOS_RENOVACION.vigente) return;
      canal.desconectarConexion(conexionId);
      registro.info(EVENTOS_CONEXION.reemplazada, { agente_id: conexion.agenteId });
    });
  }

  /** Corta al revocado y al que su tenant o sucursal dejó de operar. */
  async revalidar(conexion: ConexionAutenticada, conexionId: string): Promise<void> {
    await this.sinLanzar(conexion, async () => {
      const agente = await this.dependencias.lecturaSinTenant.agenteParaConexion(conexion.agenteId);
      const motivo = agente ? motivoDeCorte(agente) : MOTIVO_REVOCADO;
      if (motivo) this.cortar(conexion, conexionId, motivo);
    });
  }

  async cerrar(conexion: ConexionAutenticada, conexionId: string): Promise<void> {
    const { presencia, agentes, reloj, registro } = this.dependencias;
    await this.sinLanzar(conexion, () => presencia.soltar(conexion.agenteId, conexionId));
    await this.sinLanzar(conexion, () => this.enTenant(conexion, () => agentes.anotarDesconexion(conexion.agenteId, reloj.now())));
    registro.info(EVENTOS_CONEXION.desconectado, { agente_id: conexion.agenteId });
  }

  private cortar(conexion: ConexionAutenticada, conexionId: string, motivo: MotivoCorte): void {
    this.dependencias.canal.desconectarConexion(conexionId);
    this.dependencias.registro.info(EVENTOS_CONEXION.cortada, { agente_id: conexion.agenteId, motivo });
  }

  private enTenant<T>({ tenantId, sucursalId }: ConexionAutenticada, trabajo: () => Promise<T>): Promise<T> {
    const { contexto, unidadDeTrabajo } = this.dependencias;
    return contexto.run({ tenantId, branchId: sucursalId }, () => unidadDeTrabajo.run(trabajo));
  }

  private async sinLanzar(conexion: ConexionAutenticada, trabajo: () => Promise<void>): Promise<void> {
    try {
      await trabajo();
    } catch (error) {
      this.dependencias.registro.aviso(EVENTOS_CONEXION.error, { agente_id: conexion.agenteId }, error);
    }
  }
}
