import type { Agente } from '../../domain/agente.js';

export interface DatosConexion {
  versionAgente: string;
  sistemaOperativo: string;
}

/** Dentro de UnitOfWork.run; solo ve el tenant del contexto. */
export interface RepositorioAgentes {
  porId(agenteId: string): Promise<Agente | null>;
  /** Con la fila bloqueada hasta el fin de la transacción. */
  porIdParaCambiar(agenteId: string, sucursalId: string): Promise<Agente | null>;
  /** Los vigentes primero y, en cada grupo, el enrolado más reciente. */
  deSucursal(sucursalId: string): Promise<Agente[]>;
  /** LlaveInvalidaError si la llave ya es de otro agente. */
  insertar(agente: Agente): Promise<void>;
  guardarRevocacion(agente: Agente, versionEsperada: number): Promise<void>;
  /** No toca `version`. Devuelve `false` si el agente está revocado. */
  anotarConexion(agenteId: string, datos: DatosConexion, ahora: Date): Promise<boolean>;
  anotarDesconexion(agenteId: string, ahora: Date): Promise<void>;
}
