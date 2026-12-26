import {
  CANCELACION_CON_ERROR,
  CANCELACION_SIN_DATOS,
  type EjecutorCancelacion,
  type ResultadoIntentoCancelacion,
  type TitularCancelacion,
} from '@vitrina/plataforma/auditoria';
import type { AnonimizacionMensajesPort } from '@vitrina/plataforma/notificaciones';

const CODIGO_EJECUTOR_NOT = 'NOT';

/**
 * Spec 68: la cancelación ARCO en TR-NOT. Anonimiza los mensajes del titular por persona o por correo; bajas y
 * contactos inválidos conservan su hash. Pasado el tope de lotes queda en ERROR con lo hecho, y el reintento sigue.
 */
export class EjecutorCancelacionNotificaciones implements EjecutorCancelacion {
  readonly codigo = CODIGO_EJECUTOR_NOT;

  constructor(private readonly mensajes: AnonimizacionMensajesPort) {}

  async ejecutar({ personaTitularId, correo, hasta }: TitularCancelacion): Promise<ResultadoIntentoCancelacion> {
    const { mensajes, pendientes } = await this.mensajes.anonimizar({ personaId: personaTitularId, correo, hasta });
    if (pendientes) return CANCELACION_CON_ERROR;
    if (mensajes === 0) return CANCELACION_SIN_DATOS;
    return { resultado: 'ANONIMIZADO', detalle: { mensajes } };
  }
}
