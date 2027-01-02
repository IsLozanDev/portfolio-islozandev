/** Alcanza a las conexiones de todas las réplicas. El spec 133 lo amplía para imprimir. */
export interface CanalAgentes {
  desconectarAgente(agenteId: string): void;
  desconectarConexion(conexionId: string): void;
}
