import type { CorreoTitularArco, CorreoTitularComando } from '@vitrina/plataforma/auditoria';
import type { FinalidadNotificacion, NotificacionPort } from '@vitrina/plataforma/notificaciones';

const FINALIDAD_TRANSACCIONAL: FinalidadNotificacion = 'TRANSACCIONAL';

/** Spec 64: la constancia ARCO al titular sobre TR-NOT. Vive aquí porque aud no importa not (PL-10). */
export class CorreoTitularNotificaciones implements CorreoTitularArco {
  constructor(private readonly notificaciones: Pick<NotificacionPort, 'enviar'>) {}

  async enviar({ plantilla, correo, variables, claveIdempotencia, adjuntos }: CorreoTitularComando): Promise<void> {
    await this.notificaciones.enviar({ plantilla, destinatario: { correo }, variables, finalidad: FINALIDAD_TRANSACCIONAL, claveIdempotencia, adjuntos });
  }
}
