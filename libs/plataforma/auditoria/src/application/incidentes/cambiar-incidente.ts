import type { Incidente } from '../../domain/incidente/incidente.js';
import { auditarIncidente, fotoIncidente, type AccionIncidente } from './auditoria-incidente.js';
import { incidenteExistente, publicarEventos, type DependenciasIncidentes } from './dependencias-incidentes.js';

export type CambioDeIncidente = (incidente: Incidente, ahora: Date) => void;

/**
 * Lo común de los cambios de la consola: operador, relectura en la transacción, bloqueo optimista con la versión
 * leída, outbox y auditoría con el antes y el después, todo en la misma transacción.
 */
export async function cambiarIncidente(
  dependencias: DependenciasIncidentes,
  id: string,
  accion: AccionIncidente,
  cambio: CambioDeIncidente,
): Promise<Incidente> {
  const { unidadDeTrabajo, verificador, repositorio, reloj, eventos, auditoria } = dependencias;
  await verificador.exigir();
  return unidadDeTrabajo.run(async () => {
    const incidente = await incidenteExistente(repositorio, id);
    const versionLeida = incidente.version;
    const antes = fotoIncidente(incidente);
    cambio(incidente, reloj.now());
    await repositorio.actualizar(incidente, versionLeida);
    await publicarEventos(eventos, incidente);
    await auditarIncidente(auditoria, accion, incidente, antes);
    return incidente;
  });
}
