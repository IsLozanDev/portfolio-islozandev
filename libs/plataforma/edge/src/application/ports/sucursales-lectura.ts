export interface SucursalLeida {
  nombre: string;
  activa: boolean;
}

/** Dentro de UnitOfWork.run; solo ve el tenant del contexto. */
export interface SucursalesLectura {
  buscar(sucursalId: string): Promise<SucursalLeida | null>;
}
