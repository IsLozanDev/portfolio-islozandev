import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { CONFIG_AUTH } from '@vitrina/shared/auth';
import { map } from 'rxjs';
import { aUrlFirmada, type UrlFirmada, type UrlFirmadaRespuesta } from '../models/comprobante-monitor';
import { solicitar } from '../utils/solicitar';

export const RUTA_COMPROBANTES = '/fe/comprobantes';
const PARAMETRO_FORMATO = 'formato';
const FORMATO_A4 = 'A4';

/** Acciones sobre un comprobante emitido: la baja (spec 55) y el PDF A4 (spec 53). Los errores salen como `ErrorFe`. */
@Injectable({ providedIn: 'root' })
export class AccionesComprobanteCliente {
  private readonly http = inject(HttpClient);
  private readonly urlComprobantes = inject(CONFIG_AUTH).apiUrl + RUTA_COMPROBANTES;

  /** 202: SUNAT la acepta después; `plat.fe.baja` es sensible y exige aal2. */
  async solicitarBaja(comprobanteId: string, motivo: string): Promise<void> {
    await solicitar(this.http.post(`${this.urlDe(comprobanteId)}/baja`, { motivo }));
  }

  urlRepresentacion(comprobanteId: string): Promise<UrlFirmada> {
    const parametros = new HttpParams().set(PARAMETRO_FORMATO, FORMATO_A4);
    return solicitar(this.http.get<UrlFirmadaRespuesta>(`${this.urlDe(comprobanteId)}/representacion`, { params: parametros }).pipe(map(aUrlFirmada)));
  }

  private urlDe(comprobanteId: string): string {
    return `${this.urlComprobantes}/${encodeURIComponent(comprobanteId)}`;
  }
}
