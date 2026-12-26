import { HttpClient, HttpContext, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { CONFIG_AUTH, OMITIR_AVISO_ERROR } from '@vitrina/shared/auth';
import { conCuerpoJson, nombreDeArchivo } from '@vitrina/shared/ui';
import { firstValueFrom, type Observable } from 'rxjs';
import { aErrorIncidente } from '../models/error-incidente';
import { ESTADOS_ACTIVOS } from '../models/estados-incidente';
import {
  aIncidenteDetalle,
  aIncidenteListado,
  cuerpoConfirmacion,
  cuerpoMedidas,
  cuerpoNotificacion,
  cuerpoRegistro,
  type DatosConfirmacionIncidente,
  type DatosMedidasIncidente,
  type DatosNotificacionAnpd,
  type DatosRegistroIncidente,
  type FiltroIncidentes,
  type IncidenteDetalle,
  type IncidenteDetalleDto,
  type IncidenteListado,
  type InformeIncidente,
  type ListadoIncidentesDto,
  type PaginaIncidentes,
} from '../models/incidente';
import { solicitar } from '../utils/solicitar';

export const RUTA_INCIDENTES = '/aud/incidentes';
export const CABECERA_DISPOSICION = 'Content-Disposition';
/** El máximo de la API: los incidentes activos son pocos y la vista de activos los trae todos de una vez. */
const TAMANO_MAXIMO_API = 100;
const PRIMERA_PAGINA = 1;

/** El mismo nombre que arma la API, por si el navegador no deja leer `Content-Disposition`. */
export const nombreInformePorDefecto = (codigo: string): string => `informe-anpd-${codigo}.xlsx`;

/**
 * `/v1/aud/incidentes` (spec 63). Las acciones van sin el aviso global de error: cada panel muestra el suyo (409, 422).
 * Los errores salen como `ErrorIncidente`.
 */
@Injectable({ providedIn: 'root' })
export class IncidentesCliente {
  private readonly http = inject(HttpClient);
  private readonly urlIncidentes = inject(CONFIG_AUTH).apiUrl + RUTA_INCIDENTES;
  private readonly sinAvisoGlobal = new HttpContext().set(OMITIR_AVISO_ERROR, true);

  async listar(filtro: FiltroIncidentes): Promise<PaginaIncidentes> {
    let params = new HttpParams().set('pagina', filtro.pagina).set('tamano', filtro.tamano);
    if (filtro.estado) params = params.set('estado', filtro.estado);
    const respuesta = await solicitar(this.http.get<ListadoIncidentesDto>(this.urlIncidentes, { params }));
    return { items: respuesta.items.map(aIncidenteListado), total: respuesta.total };
  }

  /** `BORRADOR` y `ABIERTO` juntos, sin ordenar: la API ordena por fecha de registro y la vista, por vencimiento. */
  async listarActivos(): Promise<IncidenteListado[]> {
    const paginas = await Promise.all(ESTADOS_ACTIVOS.map((estado) => this.listar({ estado, pagina: PRIMERA_PAGINA, tamano: TAMANO_MAXIMO_API })));
    return paginas.flatMap((pagina) => pagina.items);
  }

  async consultar(id: string): Promise<IncidenteDetalle> {
    return aIncidenteDetalle(await solicitar(this.http.get<IncidenteDetalleDto>(this.urlDe(id))));
  }

  registrar(datos: DatosRegistroIncidente): Promise<IncidenteDetalle> {
    return this.enviar(this.http.post<IncidenteDetalleDto>(this.urlIncidentes, cuerpoRegistro(datos), { context: this.sinAvisoGlobal }));
  }

  confirmar(id: string, datos: DatosConfirmacionIncidente): Promise<IncidenteDetalle> {
    return this.accion(id, 'confirmacion', cuerpoConfirmacion(datos));
  }

  descartar(id: string, motivo: string): Promise<IncidenteDetalle> {
    return this.accion(id, 'descarte', { motivo });
  }

  actualizarMedidas(id: string, datos: DatosMedidasIncidente): Promise<IncidenteDetalle> {
    return this.enviar(this.http.put<IncidenteDetalleDto>(`${this.urlDe(id)}/medidas`, cuerpoMedidas(datos), { context: this.sinAvisoGlobal }));
  }

  notificarAnpd(id: string, datos: DatosNotificacionAnpd): Promise<IncidenteDetalle> {
    return this.accion(id, 'notificacion-anpd', cuerpoNotificacion(datos));
  }

  cerrar(id: string): Promise<IncidenteDetalle> {
    return this.accion(id, 'cierre', {});
  }

  async descargarInforme(id: string, codigo: string): Promise<InformeIncidente> {
    try {
      const respuesta = await firstValueFrom(
        this.http.get(`${this.urlDe(id)}/informe`, { responseType: 'blob', observe: 'response', context: this.sinAvisoGlobal }),
      );
      const nombre = nombreDeArchivo(respuesta.headers.get(CABECERA_DISPOSICION)) ?? nombreInformePorDefecto(codigo);
      return { archivo: respuesta.body ?? new Blob(), nombre };
    } catch (error) {
      throw aErrorIncidente(await conCuerpoJson(error));
    }
  }

  private accion(id: string, ruta: string, cuerpo: Record<string, unknown>): Promise<IncidenteDetalle> {
    return this.enviar(this.http.post<IncidenteDetalleDto>(`${this.urlDe(id)}/${ruta}`, cuerpo, { context: this.sinAvisoGlobal }));
  }

  private async enviar(peticion: Observable<IncidenteDetalleDto>): Promise<IncidenteDetalle> {
    return aIncidenteDetalle(await solicitar(peticion));
  }

  private urlDe(id: string): string {
    return `${this.urlIncidentes}/${encodeURIComponent(id)}`;
  }
}
