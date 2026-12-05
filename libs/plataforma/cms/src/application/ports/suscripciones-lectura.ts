/** Productos con suscripción vigente (PRUEBA o ACTIVA) del tenant del contexto, leídos de ORG. */
export interface SuscripcionesLectura {
  productosVigentes(): Promise<string[]>;
}
