import type { SuscripcionRepositorioTypeOrm } from '@vitrina/plataforma/org';
import type { SuscripcionesLectura } from '../../application/ports/suscripciones-lectura.js';

/** Suscripciones del tenant del contexto por el repositorio de ORG, en la transacción activa. */
export class SuscripcionesOrg implements SuscripcionesLectura {
  constructor(private readonly suscripciones: Pick<SuscripcionRepositorioTypeOrm, 'listar'>) {}

  async productosVigentes(): Promise<string[]> {
    const todas = await this.suscripciones.listar();
    return todas.filter((suscripcion) => suscripcion.vigente).map((suscripcion) => suscripcion.productoCodigo);
  }
}
