import type { UnitOfWork } from '@vitrina/plataforma/kernel';
import type { AdquirenteBuscado, ConteoComprobantesPort } from './ports/conteo-comprobantes.port.js';

export interface LecturaComprobantesDeAdquirente {
  contar(adquirente: AdquirenteBuscado): Promise<number>;
}

export interface DependenciasConteoComprobantes {
  unidadDeTrabajo: UnitOfWork;
  lectura: LecturaComprobantesDeAdquirente;
}

/** `CONTEO_COMPROBANTES_PORT` (spec 68): solo lee; los comprobantes no cambian. */
export class ContarComprobantesDeAdquirente implements ConteoComprobantesPort {
  constructor(private readonly dependencias: DependenciasConteoComprobantes) {}

  contarComprobantesDeAdquirente(adquirente: AdquirenteBuscado): Promise<number> {
    return this.dependencias.unidadDeTrabajo.run(() => this.dependencias.lectura.contar(adquirente));
  }
}
