import type { TypeOrmUnitOfWork } from '@vitrina/plataforma/kernel-infra';
import type { PuntoDeRetorno } from '../../application/ports/aportes-arco.port.js';

/**
 * Sobre la transacción activa, TypeORM abre una transacción anidada como SAVEPOINT: lo que el trabajo haga con el
 * EntityManager de la unidad de trabajo corre en la misma conexión y se revierte solo hasta ese punto si falla.
 */
export class PuntoDeRetornoTypeOrm implements PuntoDeRetorno {
  constructor(private readonly unidadDeTrabajo: TypeOrmUnitOfWork) {}

  intentar<T>(trabajo: () => Promise<T>): Promise<T> {
    return this.unidadDeTrabajo.manager.transaction(() => trabajo());
  }
}
