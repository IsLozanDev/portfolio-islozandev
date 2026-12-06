import type { TypeOrmUnitOfWork } from '@vitrina/plataforma/kernel-infra';
import type { NombresProductos } from '../../application/ports/nombres-productos.js';
import { ProductoSegEntidad } from '../typeorm/entidades.js';

/** `seg.producto` sobre el EntityManager de la transacción activa. Es global: no filtra por tenant. */
export class NombresProductosSeg implements NombresProductos {
  constructor(private readonly unidadDeTrabajo: TypeOrmUnitOfWork) {}

  async nombreDe(productoCodigo: string): Promise<string> {
    const producto = await this.unidadDeTrabajo.manager.getRepository(ProductoSegEntidad).findOneBy({ codigo: productoCodigo });
    return producto?.nombre ?? productoCodigo;
  }
}
