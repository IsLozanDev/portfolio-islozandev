import type { UnitOfWork } from '@vitrina/plataforma/kernel';
import type { Comprobante } from '../domain/comprobante/comprobante.js';
import { esNota } from '../domain/comprobante/tipo-comprobante.js';
import { ComprobanteNoEncontradoError } from '../domain/errores.js';
import { calcularSaldo } from '../domain/nota/saldo.js';
import type { RepositorioComprobantes } from './ports/repositorio-comprobantes.js';
import { vistaBajaDe, vistaComprobanteDe, type VistaComprobante } from './vista-comprobante.js';
import type { RepositorioBajas } from './ports/repositorio-bajas.js';

export interface DependenciasConsulta {
  unidadDeTrabajo: UnitOfWork;
  comprobantes: RepositorioComprobantes;
  bajas: Pick<RepositorioBajas, 'ultimaSolicitudDe'>;
}

/** El comprobante del tenant del contexto, con su saldo si no es una nota y su baja si la tiene (spec 55); ComprobanteNoEncontradoError también si es de otro tenant (RLS). */
export class ConsultarComprobante {
  constructor(private readonly dependencias: DependenciasConsulta) {}

  ejecutar(comprobanteId: string): Promise<VistaComprobante> {
    const { unidadDeTrabajo, comprobantes } = this.dependencias;
    return unidadDeTrabajo.run(async () => {
      const comprobante = await comprobantes.porId(comprobanteId);
      if (!comprobante) throw new ComprobanteNoEncontradoError();
      const baja = vistaBajaDe(await this.dependencias.bajas.ultimaSolicitudDe(comprobante.id));
      return vistaComprobanteDe(comprobante, await this.saldoDe(comprobante), baja);
    });
  }

  private async saldoDe(comprobante: Comprobante): Promise<string | null> {
    const { tipo, totales } = comprobante.datos;
    if (esNota(tipo)) return null;
    return calcularSaldo(totales.total, await this.dependencias.comprobantes.notasDe(comprobante.id)).aTexto();
  }
}
