import type { Incidente } from '../../domain/incidente/incidente.js';
import { ACCIONES_INCIDENTE } from './auditoria-incidente.js';
import { cambiarIncidente } from './cambiar-incidente.js';
import type { DependenciasIncidentes } from './dependencias-incidentes.js';

export interface ComandoNotificacionAnpd {
  notificadoEn: Date;
  justificacion: string | null;
}

/** ABIERTO → NOTIFICADO, o NOTIFICADO_FUERA_DE_PLAZO con justificación si pasó de vence_en (TR-CA-223). */
export class RegistrarNotificacionAnpd {
  constructor(private readonly dependencias: DependenciasIncidentes) {}

  ejecutar(id: string, { notificadoEn, justificacion }: ComandoNotificacionAnpd): Promise<Incidente> {
    return cambiarIncidente(this.dependencias, id, ACCIONES_INCIDENTE.notificarAnpd, (incidente, ahora) =>
      incidente.registrarNotificacionAnpd(notificadoEn, justificacion, ahora),
    );
  }
}
