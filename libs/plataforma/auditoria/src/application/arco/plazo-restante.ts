import { fechasPosterioresHasta } from '../../domain/arco/fechas-arco.js';
import { fechaEnPeru } from '../../domain/arco/numero-arco.js';
import type { SolicitudArco } from '../../domain/arco/solicitud-arco.js';
import type { CalendarioArco } from '../ports/dependencias-externas-arco.port.js';

/** La solicitud con lo que le queda de plazo al día de hoy en Perú. */
export interface SolicitudArcoConPlazo {
  solicitud: SolicitudArco;
  /** Días hábiles después de hoy hasta el vencimiento inclusive; 0 si venció; null si ya no está abierta. */
  diasHabilesRestantes: number | null;
  vencida: boolean;
}

/**
 * Cuenta los días hábiles que quedan con `esDiaHabil` (el calendario no cuenta días entre fechas, decisión del spec 64).
 * Recuerda cada fecha consultada: las solicitudes de un listado comparten casi todos sus días.
 */
export class PlazoRestante {
  private readonly habiles = new Map<string, Promise<boolean>>();
  private readonly hoy: string;

  constructor(
    private readonly calendario: CalendarioArco,
    ahora: Date,
  ) {
    this.hoy = fechaEnPeru(ahora);
  }

  async de(solicitud: SolicitudArco): Promise<SolicitudArcoConPlazo> {
    if (!solicitud.estaAbierta) return { solicitud, diasHabilesRestantes: null, vencida: false };
    const vencida = solicitud.vencidaAl(this.hoy);
    return { solicitud, diasHabilesRestantes: vencida ? 0 : await this.habilesHasta(solicitud.datos.plazo.venceEn), vencida };
  }

  private async habilesHasta(venceEn: string): Promise<number> {
    let restantes = 0;
    for (const fecha of fechasPosterioresHasta(this.hoy, venceEn)) {
      if (await this.esHabil(fecha)) restantes += 1;
    }
    return restantes;
  }

  private esHabil(fecha: string): Promise<boolean> {
    const conocida = this.habiles.get(fecha);
    if (conocida) return conocida;
    const consulta = this.calendario.esDiaHabil(fecha);
    this.habiles.set(fecha, consulta);
    return consulta;
  }
}
