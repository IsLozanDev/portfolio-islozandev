import { HttpClient, HttpContext, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { CONFIG_AUTH, OMITIR_AVISO_ERROR } from '@vitrina/shared/auth';
import { conCuerpoJson, nombreDeArchivo } from '@vitrina/shared/ui';
import { firstValueFrom } from 'rxjs';
import { aErrorFe, ErrorFe } from '../models/error-fe';
import { MENSAJES_ERROR_REGISTRO_VENTAS } from '../models/mensajes-registro-ventas';
import { FORMATOS_REGISTRO_VENTAS, type FormatoRegistroVentas, type SolicitudRegistroVentas } from '../models/registro-ventas';
import { CABECERA_DISPOSICION, type ArchivoExportado } from './monitor.cliente';

export const RUTA_REGISTRO_VENTAS = '/fe/registro-ventas';

const PARAMETROS_REGISTRO = {
  empresaId: 'empresa_id',
  periodo: 'periodo',
  formato: 'formato',
} as const;

const EXTENSION_POR_FORMATO: Readonly<Record<FormatoRegistroVentas, string>> = {
  [FORMATOS_REGISTRO_VENTAS.xlsx]: 'xlsx',
  [FORMATOS_REGISTRO_VENTAS.sireTxt]: 'txt',
};

/** Registro de ventas del periodo (spec 119, TR-RF-064). Los errores salen como `ErrorFe` con el texto del panel. */
@Injectable({ providedIn: 'root' })
export class RegistroVentasCliente {
  private readonly http = inject(HttpClient);
  private readonly urlRegistro = inject(CONFIG_AUTH).apiUrl + RUTA_REGISTRO_VENTAS;

  /** Sin el aviso global: el panel muestra el mensaje (422, 404, 503). */
  async descargar(solicitud: SolicitudRegistroVentas): Promise<ArchivoExportado> {
    const context = new HttpContext().set(OMITIR_AVISO_ERROR, true);
    try {
      const respuesta = await firstValueFrom(
        this.http.get(this.urlRegistro, { params: parametrosDe(solicitud), responseType: 'blob', observe: 'response', context }),
      );
      const nombre = nombreDeArchivo(respuesta.headers.get(CABECERA_DISPOSICION)) ?? nombrePorDefecto(solicitud);
      return { archivo: respuesta.body ?? new Blob(), nombre };
    } catch (error) {
      throw aErrorRegistroVentas(await conCuerpoJson(error));
    }
  }
}

function parametrosDe({ empresaId, periodo, formato }: SolicitudRegistroVentas): HttpParams {
  return new HttpParams().set(PARAMETROS_REGISTRO.empresaId, empresaId).set(PARAMETROS_REGISTRO.periodo, periodo).set(PARAMETROS_REGISTRO.formato, formato);
}

function nombrePorDefecto({ periodo, formato }: SolicitudRegistroVentas): string {
  return `registro-ventas-${periodo}.${EXTENSION_POR_FORMATO[formato]}`;
}

function aErrorRegistroVentas(error: unknown): ErrorFe {
  const errorFe = aErrorFe(error);
  const mensaje = MENSAJES_ERROR_REGISTRO_VENTAS[errorFe.codigo];
  return mensaje ? new ErrorFe(errorFe.codigo, errorFe.estado, { cause: errorFe.cause, mensaje }) : errorFe;
}
