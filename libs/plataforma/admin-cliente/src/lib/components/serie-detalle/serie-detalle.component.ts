import { Component, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { AvisosService, CargandoComponent, ChipEstadoComponent, PanelLateralComponent } from '@vitrina/shared/ui';
import { aErrorAdmin } from '../../models/error-admin';
import { ETIQUETAS_REINICIO_SERIE, ETIQUETAS_TIPO_SERIE, MENSAJES_DETALLE_SERIE, MENSAJES_ESTADO_SERIE, MENSAJES_SERIES } from '../../models/mensajes-series';
import type { DetalleSerie, EstadoSerie, Serie } from '../../models/serie';
import { tonoDeSerie } from '../../models/tonos-serie';
import { CambioEstadoSerieService } from '../../services/cambio-estado-serie.service';
import { SeriesCliente } from '../../services/series.cliente';
import { formatearFechaHora } from '../../utils/formato';

const ESTADO_NO_ENCONTRADO = 404;

export interface DatosDetalleSerie {
  serie: Serie;
  /** La lista actualiza su fila sin cerrar el panel. */
  alCambiarEstado: (estado: EstadoSerie) => void;
}

/** `no-existe`: la serie dejó de verse; el aviso ya se mostró y la lista recarga. */
export type ResultadoDetalleSerie = 'no-existe';

/** Panel de solo lectura de una serie con su auditoría y el cambio de estado al pie (spec 60). */
@Component({
  selector: 'vit-serie-detalle',
  imports: [MatButtonModule, CargandoComponent, ChipEstadoComponent, PanelLateralComponent],
  templateUrl: './serie-detalle.component.html',
})
export class SerieDetalleComponent {
  private readonly referencia = inject<MatDialogRef<SerieDetalleComponent, ResultadoDetalleSerie>>(MatDialogRef);
  private readonly datos = inject<DatosDetalleSerie>(MAT_DIALOG_DATA);
  private readonly series = inject(SeriesCliente);
  private readonly cambioEstado = inject(CambioEstadoSerieService);
  private readonly avisos = inject(AvisosService);

  protected readonly mensajes = MENSAJES_DETALLE_SERIE;
  protected readonly mensajesEstado = MENSAJES_ESTADO_SERIE;
  protected readonly titulo = MENSAJES_DETALLE_SERIE.titulo(this.datos.serie.serie, ETIQUETAS_TIPO_SERIE[this.datos.serie.tipo]);

  protected readonly detalle = signal<DetalleSerie | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly procesando = signal(false);

  protected readonly reinicio = computed(() => this.conDetalle((detalle) => ETIQUETAS_REINICIO_SERIE[detalle.reinicio]));
  protected readonly estado = computed(() => this.conDetalle((detalle) => (detalle.activa ? MENSAJES_SERIES.activa : MENSAJES_SERIES.inactiva)));
  protected readonly tonoEstado = computed(() => tonoDeSerie(this.detalle()?.activa ?? false));
  protected readonly creado = computed(() => this.conDetalle((detalle) => formatearFechaHora(new Date(detalle.creadoEn))));
  protected readonly modificado = computed(() => this.conDetalle((detalle) => formatearFechaHora(new Date(detalle.modificadoEn))));

  constructor() {
    void this.cargar();
  }

  protected cerrar(): void {
    this.referencia.close();
  }

  protected async cambiarEstado(): Promise<void> {
    const detalle = this.detalle();
    if (!detalle || this.procesando()) return;
    this.procesando.set(true);
    const resultado = await this.cambioEstado.cambiar(detalle, !detalle.activa);
    this.procesando.set(false);
    if (resultado.tipo === 'no-existe') {
      this.referencia.close('no-existe');
      return;
    }
    if (resultado.tipo !== 'cambiado') return;
    const { activa, modificadoEn } = resultado.estado;
    this.detalle.set({ ...detalle, activa, modificadoEn });
    this.datos.alCambiarEstado(resultado.estado);
  }

  private async cargar(): Promise<void> {
    try {
      this.detalle.set(await this.series.consultar(this.datos.serie.id));
    } catch (error) {
      const errorAdmin = aErrorAdmin(error);
      if (errorAdmin.estado === ESTADO_NO_ENCONTRADO) {
        this.avisos.toast('error', MENSAJES_ESTADO_SERIE.noExiste);
        this.referencia.close('no-existe');
        return;
      }
      this.error.set(errorAdmin.message);
    }
  }

  private conDetalle(texto: (detalle: DetalleSerie) => string): string {
    const detalle = this.detalle();
    return detalle ? texto(detalle) : MENSAJES_DETALLE_SERIE.sinDato;
  }
}
