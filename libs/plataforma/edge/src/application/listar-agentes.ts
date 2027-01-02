import type { Agente } from '../domain/agente.js';
import { estadoDeAgente, type AgentesPresentes, type EstadoAgente } from '../domain/estado-agente.js';
import { actorEnSucursal, type DependenciasEdge } from './dependencias-edge.js';

export interface VistaAgente {
  id: string;
  nombreEquipo: string;
  sistemaOperativo: string;
  versionAgente: string;
  estado: EstadoAgente;
  enroladoEn: Date;
  ultimaConexionEn: Date | null;
  revocadoEn: Date | null;
}

const EVENTO_PRESENCIA_ERROR = 'edge.presencia.error';

/** Agentes de la sucursal activa, con su estado en el momento de la consulta. */
export class ListarAgentes {
  constructor(private readonly dependencias: DependenciasEdge) {}

  async ejecutar(): Promise<VistaAgente[]> {
    const { unidadDeTrabajo, contexto, agentes } = this.dependencias;
    const { sucursalId } = actorEnSucursal(contexto);
    const listados = await unidadDeTrabajo.run(() => agentes.deSucursal(sucursalId));
    const presentes = await this.consultarPresencia(listados);
    return listados.map((agente) => vistaDe(agente, presentes));
  }

  /** Sin Redis la lista se muestra igual, con los vigentes en SIN_DATOS. */
  private async consultarPresencia(agentes: readonly Agente[]): Promise<AgentesPresentes> {
    const vigentes = agentes.filter((agente) => !agente.revocado).map((agente) => agente.id);
    try {
      return await this.dependencias.presencia.presentes(vigentes);
    } catch (error) {
      this.dependencias.registro.aviso(EVENTO_PRESENCIA_ERROR, {}, error);
      return null;
    }
  }
}

function vistaDe(agente: Agente, presentes: AgentesPresentes): VistaAgente {
  const { nombreEquipo, sistemaOperativo, versionAgente, enroladoEn, ultimaConexionEn, revocadoEn } = agente.datos;
  return {
    id: agente.id,
    nombreEquipo,
    sistemaOperativo,
    versionAgente,
    estado: estadoDeAgente({ id: agente.id, revocadoEn }, presentes),
    enroladoEn,
    ultimaConexionEn,
    revocadoEn,
  };
}
