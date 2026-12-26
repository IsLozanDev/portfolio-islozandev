export const ANONIMIZACION_MENSAJES_PORT = Symbol('AnonimizacionMensajesPort');

export interface AnonimizarMensajesComando {
  personaId: string | null;
  /** En claro; NOT lo compara por su hash. Uno que no es correo válido no se busca. */
  correo: string | null;
  /** Solo los mensajes creados antes: la respuesta de la cancelación es evidencia. */
  hasta: Date;
}

export interface MensajesAnonimizados {
  mensajes: number;
  /** Quedaron mensajes por anonimizar tras el tope de lotes: se sigue en el reintento. */
  pendientes: boolean;
}

/** Spec 68, TR-RF-090: cancelación ARCO en NOT, en la transacción del llamador. Bajas y contactos inválidos no cambian. */
export interface AnonimizacionMensajesPort {
  anonimizar(comando: AnonimizarMensajesComando): Promise<MensajesAnonimizados>;
}
