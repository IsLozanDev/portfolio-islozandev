/** Consulta DNS pública. Un nombre sin registros devuelve una lista vacía, no un error. */
export interface ResolutorDns {
  cname(nombre: string): Promise<string[]>;
  /** Cada registro TXT con sus fragmentos ya unidos. */
  txt(nombre: string): Promise<string[]>;
}
