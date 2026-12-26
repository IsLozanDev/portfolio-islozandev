import { HttpClient, HttpContext, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { CONFIG_AUTH, OMITIR_AVISO_ERROR } from '@vitrina/shared/auth';
import { aCumplimientoArco, type CumplimientoArco, type CumplimientoArcoDto } from '../models/cumplimiento-arco';
import {
  aSolicitudArcoDetalle,
  aSolicitudArcoListada,
  aSolicitudArcoRegistrada,
  cuerpoRegistro,
  type DatosDecisionArco,
  type DatosRegistroArco,
  type FiltroSolicitudesArco,
  type ListadoSolicitudesArcoDto,
  type PaginaSolicitudesArco,
  type SolicitudArcoDetalle,
  type SolicitudArcoDetalleDto,
  type SolicitudArcoRegistrada,
  type SolicitudArcoRegistradaDto,
} from '../models/solicitud-arco';
import { solicitar } from '../utils/solicitar';

export const RUTA_ARCO = '/aud/arco';
const RUTA_CUMPLIMIENTO = 'cumplimiento';
const VERDADERO = 'true';

/** La decisión y la cancelación se confirman en la pantalla antes de enviarlas (TR-RNF-021): la API exige `confirmado`. */
const CONFIRMADO_EN_PANTALLA = true;

/**
 * `/v1/aud/arco` (specs 64, 65, 67, 67b y 68). Registro y pasos van sin el aviso global de error:
 * la pantalla muestra el suyo (409, 422). Los errores salen como `ErrorArco`.
 */
@Injectable({ providedIn: 'root' })
export class ArcoCliente {
  private readonly http = inject(HttpClient);
  private readonly urlArco = inject(CONFIG_AUTH).apiUrl + RUTA_ARCO;
  private readonly sinAvisoGlobal = new HttpContext().set(OMITIR_AVISO_ERROR, true);

  async listar(filtro: FiltroSolicitudesArco): Promise<PaginaSolicitudesArco> {
    const respuesta = await solicitar(this.http.get<ListadoSolicitudesArcoDto>(this.urlArco, { params: parametrosDeFiltro(filtro) }));
    return { items: respuesta.items.map(aSolicitudArcoListada), total: respuesta.total };
  }

  async consultar(id: string): Promise<SolicitudArcoDetalle> {
    return aSolicitudArcoDetalle(await solicitar(this.http.get<SolicitudArcoDetalleDto>(this.urlDe(id))));
  }

  async cumplimiento(anio: number): Promise<CumplimientoArco> {
    const peticion = this.http.get<CumplimientoArcoDto>(`${this.urlArco}/${RUTA_CUMPLIMIENTO}`, { params: new HttpParams().set('anio', anio) });
    return aCumplimientoArco(await solicitar(peticion));
  }

  async registrar(datos: DatosRegistroArco): Promise<SolicitudArcoRegistrada> {
    const peticion = this.http.post<SolicitudArcoRegistradaDto>(this.urlArco, cuerpoRegistro(datos), { context: this.sinAvisoGlobal });
    return aSolicitudArcoRegistrada(await solicitar(peticion));
  }

  /** También reintenta los aportes en ERROR: la API vuelve a pedir solo esos. */
  iniciarAtencion(id: string, version: number): Promise<SolicitudArcoDetalle> {
    return this.paso(id, 'atencion', { version });
  }

  decidir(id: string, { decision, fundamento, version }: DatosDecisionArco): Promise<SolicitudArcoDetalle> {
    return this.paso(id, 'decision', { decision, fundamento: fundamento.trim(), confirmado: CONFIRMADO_EN_PANTALLA, version });
  }

  marcarEjecutada(id: string, version: number): Promise<SolicitudArcoDetalle> {
    return this.paso(id, 'ejecucion', { version });
  }

  /** También reintenta: la API corre solo los ejecutores pendientes o en ERROR (spec 68). */
  ejecutarCancelacion(id: string, version: number): Promise<SolicitudArcoDetalle> {
    return this.paso(id, 'cancelacion', { version, confirmado: CONFIRMADO_EN_PANTALLA });
  }

  prorrogar(id: string, justificacion: string, version: number): Promise<SolicitudArcoDetalle> {
    return this.paso(id, 'prorroga', { justificacion: justificacion.trim(), version });
  }

  responder(id: string, version: number): Promise<SolicitudArcoDetalle> {
    return this.paso(id, 'respuesta', { version });
  }

  private async paso(id: string, ruta: string, cuerpo: Record<string, unknown>): Promise<SolicitudArcoDetalle> {
    const peticion = this.http.post<SolicitudArcoDetalleDto>(`${this.urlDe(id)}/${ruta}`, cuerpo, { context: this.sinAvisoGlobal });
    return aSolicitudArcoDetalle(await solicitar(peticion));
  }

  private urlDe(id: string): string {
    return `${this.urlArco}/${encodeURIComponent(id)}`;
  }
}

/** Sin estado elegido, `soloAbiertas` pide las tres abiertas ordenadas por vencimiento. */
function parametrosDeFiltro(filtro: FiltroSolicitudesArco): HttpParams {
  const opcionales: [string, string | undefined][] = [
    ['estado', filtro.estado],
    ['derecho', filtro.derecho],
    ['vencidas', filtro.soloVencidas ? VERDADERO : undefined],
    ['abiertas', filtro.soloAbiertas && !filtro.estado ? VERDADERO : undefined],
  ];
  return opcionales.reduce(
    (parametros, [clave, valor]) => (valor ? parametros.set(clave, valor) : parametros),
    new HttpParams().set('pagina', filtro.pagina).set('tamano', filtro.tamano),
  );
}
