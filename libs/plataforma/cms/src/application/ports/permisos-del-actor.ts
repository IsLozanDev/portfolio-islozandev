/** Si el usuario del contexto tiene un permiso en la sucursal activa. */
export interface PermisosDelActor {
  tiene(permiso: string): Promise<boolean>;
}
