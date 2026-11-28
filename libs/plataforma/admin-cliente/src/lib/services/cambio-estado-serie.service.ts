import { inject, Injectable } from '@angular/core';
import { AvisosService } from '@vitrina/shared/ui';
import { aErrorAdmin, CODIGO_NO_ENCONTRADO, type ErrorAdmin } from '../models/error-admin';
import { MENSAJES_ESTADO_SERIE } from '../models/mensajes-series';
import type { EstadoSerie, Serie } from '../models/serie';
import { esComprobante } from '../utils/reglas-serie';
import { SeriesCliente } from './series.cliente';

const CODIGO_SERIE_NO_ENCONTRADA = 'SERIE_NO_ENCONTRADA';
const CODIGO_ACTOR_SIN_ALCANCE = 'ACTOR_SIN_ALCANCE';
const CODIGOS_NO_EXISTE: readonly string[] = [CODIGO_SERIE_NO_ENCONTRADA, CODIGO_NO_ENCONTRADO];

/** `no-existe`: quien llamó recarga la lista. Los avisos ya se mostraron. */
export type ResultadoCambioEstado = { tipo: 'cambiado'; estado: EstadoSerie } | { tipo: 'cancelado' } | { tipo: 'no-existe' } | { tipo: 'fallido' };

type SerieACambiar = Pick<Serie, 'id' | 'serie' | 'tipo'>;

/** Activar directo e inactivar con confirmación destructiva (TR-RNF-021), desde la fila o el detalle (spec 60). */
@Injectable({ providedIn: 'root' })
export class CambioEstadoSerieService {
  private readonly series = inject(SeriesCliente);
  private readonly avisos = inject(AvisosService);

  async cambiar(serie: SerieACambiar, activa: boolean): Promise<ResultadoCambioEstado> {
    if (!activa && !(await this.confirmarInactivar(serie))) return { tipo: 'cancelado' };
    try {
      const estado = await this.series.cambiarEstado(serie.id, activa);
      // `cambiado: false`: otra persona ya lo cambió; la fila se actualiza sin aviso.
      if (estado.cambiado) this.avisos.toast('exito', activa ? MENSAJES_ESTADO_SERIE.activada(serie.serie) : MENSAJES_ESTADO_SERIE.inactivada(serie.serie));
      return { tipo: 'cambiado', estado };
    } catch (error) {
      return this.avisarError(aErrorAdmin(error));
    }
  }

  private async confirmarInactivar(serie: SerieACambiar): Promise<boolean> {
    const { confirmado } = await this.avisos.confirmarDestructiva({
      titulo: MENSAJES_ESTADO_SERIE.tituloInactivar(serie.serie),
      texto: esComprobante(serie.tipo) ? MENSAJES_ESTADO_SERIE.textoInactivarComprobante : undefined,
      textoConfirmar: MENSAJES_ESTADO_SERIE.inactivar,
    });
    return confirmado;
  }

  private avisarError(error: ErrorAdmin): ResultadoCambioEstado {
    if (CODIGOS_NO_EXISTE.includes(error.codigo)) {
      this.avisos.toast('error', MENSAJES_ESTADO_SERIE.noExiste);
      return { tipo: 'no-existe' };
    }
    this.avisos.toast('error', error.codigo === CODIGO_ACTOR_SIN_ALCANCE ? MENSAJES_ESTADO_SERIE.sinAlcance : error.message);
    return { tipo: 'fallido' };
  }
}
