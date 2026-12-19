import type { IdGenerator } from '@vitrina/plataforma/kernel';
import { ConflictoVersionArcoError } from '../../domain/arco/errores-arco.js';
import type { MensajeTitularArco } from '../../domain/arco/respuesta-arco.js';
import type { SolicitudArco } from '../../domain/arco/solicitud-arco.js';
import type { AdjuntoCorreoTitular, CorreoTitularArco } from '../ports/correo-titular-arco.port.js';
import { auditarSolicitudArco, type AccionArco } from './auditoria-arco.js';
import { publicarEventos, solicitudExistente, type DependenciasArco } from './dependencias-arco.js';

/** La solicitud y la versión que el responsable tenía a la vista al pedir el paso. */
export interface SolicitudEnVersion {
  id: string;
  version: number;
}

/** Lo que el paso agrega a la auditoría además de la solicitud; nada si no devuelve. */
export type DetalleDeAuditoria = Record<string, unknown>;
export type PasoDeAtencion = (solicitud: SolicitudArco, ahora: Date) => Promise<DetalleDeAuditoria | void> | DetalleDeAuditoria | void;

/** Los pasos que le escriben al titular: el correo se une a la transacción del paso. */
export interface DependenciasAtencionConCorreo extends DependenciasArco {
  correo: CorreoTitularArco;
  ids: IdGenerator;
}

/**
 * Lo común de los pasos de la atención (spec 65): relectura en la transacción, bloqueo optimista con la versión que
 * trajo el pedido, outbox y auditoría, todo en la misma transacción (regla 4).
 */
export function atenderSolicitudArco(
  dependencias: DependenciasArco,
  { id, version }: SolicitudEnVersion,
  accion: AccionArco,
  paso: PasoDeAtencion,
): Promise<SolicitudArco> {
  const { unidadDeTrabajo, repositorio, reloj, eventos, auditoria } = dependencias;
  return unidadDeTrabajo.run(async () => {
    const solicitud = await solicitudExistente(repositorio, id);
    if (solicitud.version !== version) throw new ConflictoVersionArcoError();
    const detalle = await paso(solicitud, reloj.now());
    await repositorio.actualizar(solicitud, version);
    await publicarEventos(eventos, solicitud);
    await auditarSolicitudArco(auditoria, accion, solicitud, detalle ?? {});
    return solicitud;
  });
}

/**
 * Sin correo del titular no se envía nada: el responsable le entrega la respuesta. La clave es nueva en cada envío
 * porque el paso que lo origina ocurre una sola vez por solicitud.
 */
export async function avisarAlTitular(
  { correo, ids }: Pick<DependenciasAtencionConCorreo, 'correo' | 'ids'>,
  solicitud: SolicitudArco,
  mensaje: MensajeTitularArco,
  adjuntos: readonly AdjuntoCorreoTitular[] = [],
): Promise<void> {
  const destino = solicitud.datos.titular.correo;
  if (!destino) return;
  await correo.enviar({ plantilla: mensaje.plantilla, correo: destino, variables: mensaje.variables, claveIdempotencia: ids.next(), adjuntos });
}
