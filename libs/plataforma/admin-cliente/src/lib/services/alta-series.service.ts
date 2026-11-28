import { inject, Injectable } from '@angular/core';
import { aErrorAdmin } from '../models/error-admin';
import type { DetalleSerie, NuevaSerie, TipoSerie } from '../models/serie';
import { seriesDeNotas } from '../utils/reglas-serie';
import { SeriesCliente } from './series.cliente';

export const CODIGO_SERIE_DUPLICADA = 'SERIE_DUPLICADA';

/** `ya-existia`: un 409 en una nota cuenta como hecha (spec 10 trata igual un 409 repetido). */
export type ResultadoNota = { tipo: TipoSerie; estado: 'creada' } | { tipo: TipoSerie; estado: 'ya-existia' } | { tipo: TipoSerie; estado: 'error'; mensaje: string };

export interface ResultadoAltaSeries {
  principal: DetalleSerie;
  notas: ResultadoNota[];
}

/**
 * Alta de una serie y, si se pide, de sus notas de crédito y débito con el mismo código: `POST` en serie desde el
 * front, sin endpoint atómico (spec 60). Si la principal falla, lanza su `ErrorAdmin` y no se intentan las notas.
 */
@Injectable({ providedIn: 'root' })
export class AltaSeriesService {
  private readonly series = inject(SeriesCliente);

  async crear(nueva: NuevaSerie, conNotas: boolean): Promise<ResultadoAltaSeries> {
    const principal = await this.series.crear(nueva);
    const notas: ResultadoNota[] = [];
    if (!conNotas) return { principal, notas };
    for (const nota of seriesDeNotas(nueva)) notas.push(await this.crearNota(nota));
    return { principal, notas };
  }

  private async crearNota(nota: NuevaSerie): Promise<ResultadoNota> {
    try {
      await this.series.crear(nota);
      return { tipo: nota.tipo, estado: 'creada' };
    } catch (error) {
      const errorAdmin = aErrorAdmin(error);
      if (errorAdmin.codigo === CODIGO_SERIE_DUPLICADA) return { tipo: nota.tipo, estado: 'ya-existia' };
      return { tipo: nota.tipo, estado: 'error', mensaje: errorAdmin.message };
    }
  }
}
