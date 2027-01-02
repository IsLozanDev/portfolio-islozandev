import { HttpClient, HttpContext } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { CONFIG_AUTH, OMITIR_AVISO_ERROR } from '@vitrina/shared/auth';
import { filaAAgente, type Agente, type CodigoActivacion, type CodigoActivacionRespuesta, type FilaAgenteRespuesta } from '../models/agente';
import { solicitar } from '../utils/solicitar';

const RUTA_EDGE = '/edge';

/** Agentes locales de la sucursal activa, que viaja en `X-Sucursal-Id` (spec 132). Los errores salen como `ErrorAdmin`. */
@Injectable({ providedIn: 'root' })
export class AgentesCliente {
  private readonly http = inject(HttpClient);
  private readonly urlEdge = inject(CONFIG_AUTH).apiUrl + RUTA_EDGE;
  /** Los errores los muestran la página y el panel; además, la lista se pide cada pocos segundos. */
  private readonly sinAvisoGlobal = new HttpContext().set(OMITIR_AVISO_ERROR, true);

  async listar(): Promise<Agente[]> {
    const filas = await solicitar(this.http.get<FilaAgenteRespuesta[]>(`${this.urlEdge}/agentes`, { context: this.sinAvisoGlobal }));
    return filas.map(filaAAgente);
  }

  async generarCodigo(): Promise<CodigoActivacion> {
    const { codigo, vence_en: venceEn } = await solicitar(this.http.post<CodigoActivacionRespuesta>(`${this.urlEdge}/codigos-activacion`, null, { context: this.sinAvisoGlobal }));
    return { codigo, venceEn: new Date(venceEn) };
  }

  async revocar(agenteId: string): Promise<void> {
    await solicitar(this.http.post<void>(`${this.urlEdge}/agentes/${encodeURIComponent(agenteId)}/revocar`, null, { context: this.sinAvisoGlobal }));
  }
}
