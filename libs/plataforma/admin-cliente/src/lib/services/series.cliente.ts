import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { CONFIG_AUTH } from '@vitrina/shared/auth';
import {
  cuerpoNuevaSerie,
  filaADetalleSerie,
  filaAEstadoSerie,
  filaASerie,
  type DetalleSerie,
  type EstadoSerie,
  type EstadoSerieRespuesta,
  type FilaDetalleSerieRespuesta,
  type FilaSerieRespuesta,
  type FiltroSeries,
  type NuevaSerie,
  type Serie,
} from '../models/serie';
import { solicitar } from '../utils/solicitar';

const RUTA_SERIES = '/seq/series';

/** Series de numeración del tenant (spec 10, TR-RF-035). Sin paginar. Los errores salen como `ErrorAdmin`. */
@Injectable({ providedIn: 'root' })
export class SeriesCliente {
  private readonly http = inject(HttpClient);
  private readonly urlSeries = inject(CONFIG_AUTH).apiUrl + RUTA_SERIES;

  async listar(filtro: FiltroSeries): Promise<Serie[]> {
    const filas = await solicitar(this.http.get<FilaSerieRespuesta[]>(this.urlSeries, { params: parametrosDe(filtro) }));
    return filas.map(filaASerie);
  }

  async consultar(serieId: string): Promise<DetalleSerie> {
    return filaADetalleSerie(await solicitar(this.http.get<FilaDetalleSerieRespuesta>(this.urlDe(serieId))));
  }

  async crear(nueva: NuevaSerie): Promise<DetalleSerie> {
    return filaADetalleSerie(await solicitar(this.http.post<FilaDetalleSerieRespuesta>(this.urlSeries, cuerpoNuevaSerie(nueva))));
  }

  async cambiarEstado(serieId: string, activa: boolean): Promise<EstadoSerie> {
    return filaAEstadoSerie(await solicitar(this.http.put<EstadoSerieRespuesta>(`${this.urlDe(serieId)}/estado`, { activa })));
  }

  private urlDe(serieId: string): string {
    return `${this.urlSeries}/${encodeURIComponent(serieId)}`;
  }
}

function parametrosDe(filtro: FiltroSeries): HttpParams {
  let parametros = new HttpParams();
  if (filtro.empresaId) parametros = parametros.set('empresa_id', filtro.empresaId);
  if (filtro.sucursalId) parametros = parametros.set('sucursal_id', filtro.sucursalId);
  if (filtro.tipo) parametros = parametros.set('tipo', filtro.tipo);
  if (filtro.activa !== undefined) parametros = parametros.set('activa', filtro.activa);
  return parametros;
}
