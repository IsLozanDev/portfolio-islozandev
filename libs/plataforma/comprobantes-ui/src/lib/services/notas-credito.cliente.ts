import { HttpClient, HttpHeaders } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { CONFIG_AUTH } from '@vitrina/shared/auth';
import { map } from 'rxjs';
import { aCuerpoNotaCredito, aNotaCreditoEmitida, type NotaCreditoEmitida, type NotaCreditoEmitidaRespuesta, type SolicitudNotaCredito } from '../models/nota-credito';
import { solicitar } from '../utils/solicitar';
import { RUTA_COMPROBANTES } from './acciones-comprobante.cliente';

const CABECERA_IDEMPOTENCIA = 'Idempotency-Key';

/** Emisión de notas de crédito (spec 54). Los errores salen como `ErrorFe`; `plat.fe.nota_credito` es sensible y exige aal2. */
@Injectable({ providedIn: 'root' })
export class NotasCreditoCliente {
  private readonly http = inject(HttpClient);
  private readonly urlComprobantes = inject(CONFIG_AUTH).apiUrl + RUTA_COMPROBANTES;

  /** 201 si la emite; 200 si la clave se repite con el mismo contenido. Las dos devuelven la misma nota. */
  emitirNotaCredito(comprobanteId: string, solicitud: SolicitudNotaCredito, claveIdempotencia: string): Promise<NotaCreditoEmitida> {
    const url = `${this.urlComprobantes}/${encodeURIComponent(comprobanteId)}/notas-credito`;
    const cabeceras = new HttpHeaders({ [CABECERA_IDEMPOTENCIA]: claveIdempotencia });
    return solicitar(this.http.post<NotaCreditoEmitidaRespuesta>(url, aCuerpoNotaCredito(solicitud), { headers: cabeceras }).pipe(map(aNotaCreditoEmitida)));
  }
}
