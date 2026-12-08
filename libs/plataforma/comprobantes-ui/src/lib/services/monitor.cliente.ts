import { HttpClient, HttpContext, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { CONFIG_AUTH, OMITIR_AVISO_ERROR } from '@vitrina/shared/auth';
import { conCuerpoJson, nombreDeArchivo } from '@vitrina/shared/ui';
import { firstValueFrom, map, type Observable } from 'rxjs';
import {
  aDetalleMonitor,
  aListadoMonitor,
  aTotalesPorEstado,
  aUrlFirmada,
  type DetalleMonitor,
  type DetalleMonitorRespuesta,
  type ListadoMonitor,
  type ListadoMonitorRespuesta,
  type TotalesPorEstado,
  type TotalesPorEstadoRespuesta,
  type UrlFirmada,
  type UrlFirmadaRespuesta,
} from '../models/comprobante-monitor';
import { aErrorFe } from '../models/error-fe';
import { PARAMETRO_URL_MONITOR, TAMANO_PAGINA_MONITOR, type FiltroMonitor, type FiltroMonitorSinPagina } from '../models/filtro-monitor';
import { conErroresFe, solicitar } from '../utils/solicitar';

export const RUTA_MONITOR = '/fe/monitor/comprobantes';
export const CABECERA_DISPOSICION = 'Content-Disposition';
const VERDADERO = 'true';

export type ArchivoCpe = 'xml' | 'cdr';

export interface ArchivoExportado {
  archivo: Blob;
  nombre: string;
}

/** Monitor de comprobantes (spec 57, TR-RF-063). Los errores salen como `ErrorFe`. */
@Injectable({ providedIn: 'root' })
export class MonitorCliente {
  private readonly http = inject(HttpClient);
  private readonly urlMonitor = inject(CONFIG_AUTH).apiUrl + RUTA_MONITOR;

  listar(filtro: FiltroMonitor): Promise<ListadoMonitor> {
    const parametros = parametrosDeFiltro(filtro).set(PARAMETRO_URL_MONITOR.pagina, filtro.pagina).set(PARAMETRO_URL_MONITOR.tamano, TAMANO_PAGINA_MONITOR);
    return solicitar(this.http.get<ListadoMonitorRespuesta>(this.urlMonitor, { params: parametros }).pipe(map(aListadoMonitor)));
  }

  /** Sin el filtro de estado: los totales no cambian al pulsar un contador. */
  totales(filtro: FiltroMonitorSinPagina): Promise<TotalesPorEstado> {
    const parametros = parametrosDeFiltro({ ...filtro, estado: undefined });
    return solicitar(this.http.get<TotalesPorEstadoRespuesta>(`${this.urlMonitor}/totales`, { params: parametros }).pipe(map(aTotalesPorEstado)));
  }

  detalle(comprobanteId: string): Promise<DetalleMonitor> {
    return solicitar(this.observarDetalle(comprobanteId));
  }

  /** Como `detalle`, sin convertir a promesa: desuscribirse aborta la petición (sondeo tras el reenvío). */
  observarDetalle(comprobanteId: string): Observable<DetalleMonitor> {
    return conErroresFe(this.http.get<DetalleMonitorRespuesta>(this.urlDe(comprobanteId)).pipe(map(aDetalleMonitor)));
  }

  /** 202: el envío es asíncrono; se sigue con `SeguimientoReenvioService`. */
  async reenviar(comprobanteId: string): Promise<void> {
    await solicitar(this.http.post(`${this.urlDe(comprobanteId)}/reenvio`, null));
  }

  urlArchivo(comprobanteId: string, archivo: ArchivoCpe): Promise<UrlFirmada> {
    return solicitar(this.http.get<UrlFirmadaRespuesta>(`${this.urlDe(comprobanteId)}/${archivo}`).pipe(map(aUrlFirmada)));
  }

  /** XLSX con los filtros, incluido el de estado. Sin el aviso global: la página muestra el mensaje (422, 503). */
  async exportar(filtro: FiltroMonitorSinPagina): Promise<ArchivoExportado> {
    const context = new HttpContext().set(OMITIR_AVISO_ERROR, true);
    try {
      const respuesta = await firstValueFrom(
        this.http.get(`${this.urlMonitor}/exportacion`, { params: parametrosDeFiltro(filtro), responseType: 'blob', observe: 'response', context }),
      );
      const nombre = nombreDeArchivo(respuesta.headers.get(CABECERA_DISPOSICION)) ?? nombrePorDefecto(filtro);
      return { archivo: respuesta.body ?? new Blob(), nombre };
    } catch (error) {
      throw aErrorFe(await conCuerpoJson(error));
    }
  }

  private urlDe(comprobanteId: string): string {
    return `${this.urlMonitor}/${encodeURIComponent(comprobanteId)}`;
  }
}

function nombrePorDefecto(filtro: FiltroMonitorSinPagina): string {
  return `comprobantes-${filtro.desde.replaceAll('-', '')}-${filtro.hasta.replaceAll('-', '')}.xlsx`;
}

function parametrosDeFiltro(filtro: FiltroMonitorSinPagina): HttpParams {
  const opcionales: [string, string | undefined][] = [
    [PARAMETRO_URL_MONITOR.sucursalId, filtro.sucursalId],
    [PARAMETRO_URL_MONITOR.tipo, filtro.tipo],
    [PARAMETRO_URL_MONITOR.estado, filtro.estado],
    [PARAMETRO_URL_MONITOR.vencido, filtro.soloVencidos ? VERDADERO : undefined],
  ];
  return opcionales.reduce(
    (parametros, [clave, valor]) => (valor ? parametros.set(clave, valor) : parametros),
    new HttpParams().set(PARAMETRO_URL_MONITOR.desde, filtro.desde).set(PARAMETRO_URL_MONITOR.hasta, filtro.hasta),
  );
}
