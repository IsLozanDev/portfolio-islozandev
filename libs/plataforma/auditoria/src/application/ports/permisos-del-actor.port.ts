/** Si el usuario del contexto tiene un permiso en la sucursal activa. Sin usuario, no. */
export interface PermisosDelActor {
  tiene(permiso: string): Promise<boolean>;
}
