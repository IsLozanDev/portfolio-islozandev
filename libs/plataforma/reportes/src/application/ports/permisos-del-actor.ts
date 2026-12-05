/** Permisos efectivos del actor del contexto en su sucursal activa (TR-RF-015). */
export interface PermisosDelActor {
  tiene(permiso: string): Promise<boolean>;
}
