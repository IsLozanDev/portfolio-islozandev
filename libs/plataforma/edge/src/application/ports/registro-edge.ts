/** Log estructurado. Nunca lleva el código, el token, la llave ni el nombre del equipo (TR-RNF-026). */
export interface RegistroEdge {
  info(evento: string, datos: Record<string, unknown>): void;
  aviso(evento: string, datos: Record<string, unknown>, error?: unknown): void;
}
