import type { AnonimizarMensajesDePersona } from './anonimizar-mensajes-de-persona.js';
import type { HashearDestino } from './dependencias.js';
import type { AnonimizacionMensajesPort, AnonimizarMensajesComando, MensajesAnonimizados } from './ports/anonimizacion-mensajes.port.js';
import { normalizarCorreo } from '../domain/correo-destino.js';
import { DestinoInvalidoError } from '../domain/errores.js';

/** `ANONIMIZACION_MENSAJES_PORT`: el correo llega en claro y se busca por su hash, como se guardó. */
export class ServicioAnonimizacionMensajes implements AnonimizacionMensajesPort {
  constructor(
    private readonly anonimizarMensajes: AnonimizarMensajesDePersona,
    private readonly hashearDestino: HashearDestino,
  ) {}

  anonimizar({ personaId, correo, hasta }: AnonimizarMensajesComando): Promise<MensajesAnonimizados> {
    return this.anonimizarMensajes.ejecutar({ personaId, destinoHash: this.hashDe(correo), hasta });
  }

  private hashDe(correo: string | null): string | null {
    if (correo === null) return null;
    try {
      return this.hashearDestino(normalizarCorreo(correo));
    } catch (error) {
      if (error instanceof DestinoInvalidoError) return null;
      throw error;
    }
  }
}
