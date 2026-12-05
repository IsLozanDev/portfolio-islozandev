import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { CONFIG_AUTH } from '@vitrina/shared/auth';
import {
  cuerpoNuevoValor,
  respuestaADetalleParametro,
  respuestaAEfectivo,
  respuestaAParametro,
  type AmbitoNivel,
  type DetalleParametro,
  type DetalleParametroRespuesta,
  type FiltroParametros,
  type NuevoValor,
  type Parametro,
  type ParametroRespuesta,
  type RestablecidoRespuesta,
  type ValorEfectivo,
  type ValorFijado,
  type ValorFijadoRespuesta,
} from '../models/parametro';
import { solicitar } from '../utils/solicitar';

const RUTA_PARAMETROS = '/cfg/parametros';
const SEGMENTO_VALORES = 'valores';

/** Parámetros del tenant (spec 09, TR-RF-031 y TR-RF-033). Sin paginar. Los errores salen como `ErrorAdmin`. */
@Injectable({ providedIn: 'root' })
export class ParametrosCliente {
  private readonly http = inject(HttpClient);
  private readonly urlParametros = inject(CONFIG_AUTH).apiUrl + RUTA_PARAMETROS;

  /** Cada parámetro trae su valor efectivo en la sucursal de la sesión (`X-Sucursal-Id`). */
  async listar(filtro: FiltroParametros): Promise<Parametro[]> {
    const filas = await solicitar(this.http.get<ParametroRespuesta[]>(this.urlParametros, { params: parametrosDeFiltro(filtro) }));
    return filas.map(respuestaAParametro);
  }

  async consultar(codigo: string): Promise<DetalleParametro> {
    return respuestaADetalleParametro(await solicitar(this.http.get<DetalleParametroRespuesta>(this.urlDe(codigo))));
  }

  async fijar(codigo: string, nuevo: NuevoValor): Promise<ValorFijado> {
    const respuesta = await solicitar(this.http.put<ValorFijadoRespuesta>(this.urlDeValores(codigo), cuerpoNuevoValor(nuevo)));
    return { cambiado: respuesta.cambiado };
  }

  /** Borra el valor del nivel y devuelve lo que ese nivel hereda ahora. La confirmación la pide la pantalla. */
  async restablecer(codigo: string, nivel: AmbitoNivel): Promise<ValorEfectivo> {
    const respuesta = await solicitar(this.http.delete<RestablecidoRespuesta>(this.urlDeValores(codigo), { params: parametrosDeNivel(nivel) }));
    return respuestaAEfectivo(respuesta.efectivo);
  }

  private urlDe(codigo: string): string {
    return `${this.urlParametros}/${encodeURIComponent(codigo)}`;
  }

  private urlDeValores(codigo: string): string {
    return `${this.urlDe(codigo)}/${SEGMENTO_VALORES}`;
  }
}

function parametrosDeFiltro(filtro: FiltroParametros): HttpParams {
  let parametros = new HttpParams();
  if (filtro.producto) parametros = parametros.set('producto', filtro.producto);
  if (filtro.q) parametros = parametros.set('q', filtro.q);
  if (filtro.obsoletos) parametros = parametros.set('obsoletos', true);
  return parametros;
}

function parametrosDeNivel(nivel: AmbitoNivel): HttpParams {
  let parametros = new HttpParams().set('alcance', nivel.alcance).set('confirmar', true);
  if (nivel.empresaId) parametros = parametros.set('empresa_id', nivel.empresaId);
  if (nivel.sucursalId) parametros = parametros.set('sucursal_id', nivel.sucursalId);
  return parametros;
}
