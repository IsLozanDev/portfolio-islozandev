import type { LecturaOrganizacion } from '@vitrina/plataforma/org';
import type { SucursalesLectura, SucursalLeida } from '../../application/ports/sucursales-lectura.js';

export class SucursalesOrg implements SucursalesLectura {
  constructor(private readonly organizacion: Pick<LecturaOrganizacion, 'sucursal'>) {}

  async buscar(sucursalId: string): Promise<SucursalLeida | null> {
    const sucursal = await this.organizacion.sucursal(sucursalId);
    return sucursal && { nombre: sucursal.nombre, activa: sucursal.activo };
  }
}
