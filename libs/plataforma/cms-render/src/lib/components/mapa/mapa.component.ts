import { afterNextRender, Component, DestroyRef, effect, ElementRef, inject, input, output, signal, viewChild } from '@angular/core';
import { CONFIG_MAPA } from '../../config/mapa.config';
import type { CoordenadasMapa, EventosMapa, MapaDibujado, MarcadorMapa } from '../../models/mapa';
import { MotorMapaService } from '../../services/motor-mapa.service';

/** Mapa centrado en unas coordenadas, con su zoom y un marcador. Se pinta solo en el navegador. */
@Component({
  selector: 'cms-mapa',
  templateUrl: './mapa.component.html',
  styleUrl: './mapa.component.css',
  host: { '[hidden]': 'fallo()' },
})
export class CmsMapaComponent {
  readonly centro = input.required<CoordenadasMapa>();
  readonly zoom = input.required<number>();
  readonly marcador = input<CoordenadasMapa | null>(null);
  readonly interactivo = input(true);
  /** Clic, arrastre y teclado mueven el marcador y emiten los cambios. */
  readonly editable = input(false);
  readonly colorMarcador = input.required<string>();
  readonly etiqueta = input.required<string>();

  readonly marcadorCambiado = output<CoordenadasMapa>();
  readonly zoomCambiado = output<number>();

  private readonly motor = inject(MotorMapaService);
  private readonly config = inject(CONFIG_MAPA);
  private readonly contenedor = viewChild.required<ElementRef<HTMLElement>>('contenedor');
  private readonly mapa = signal<MapaDibujado | null>(null);
  private destruido = false;

  protected readonly fallo = signal(false);

  constructor() {
    afterNextRender(() => void this.pintar());
    effect(() => this.mapa()?.centrar(this.centro()));
    effect(() => this.mapa()?.fijarZoom(this.zoom()));
    effect(() => this.mapa()?.ponerMarcador(this.marcadorDibujado()));
    inject(DestroyRef).onDestroy(() => {
      this.destruido = true;
      this.mapa()?.destruir();
    });
  }

  private async pintar(): Promise<void> {
    const mapa = await this.motor.crear({
      contenedor: this.contenedor().nativeElement,
      urlEstilo: this.config.urlEstilo,
      urlWorker: this.config.urlWorker,
      centro: this.centro(),
      zoom: this.zoom(),
      interactivo: this.interactivo() || this.editable(),
      eventos: this.editable() ? this.eventos() : undefined,
      alFallar: () => this.fallo.set(true),
    });
    if (this.destruido) {
      mapa?.destruir();
      return;
    }
    this.mapa.set(mapa);
  }

  private marcadorDibujado(): MarcadorMapa | null {
    const coordenadas = this.marcador();
    return coordenadas ? { coordenadas, color: this.colorMarcador(), editable: this.editable() } : null;
  }

  private eventos(): EventosMapa {
    return {
      alHacerClic: (coordenadas) => this.marcadorCambiado.emit(coordenadas),
      alSoltarMarcador: (coordenadas) => this.marcadorCambiado.emit(coordenadas),
      alCambiarZoom: (zoom) => this.emitirZoom(zoom),
    };
  }

  /** El esquema del bloque guarda el zoom entero: solo se avisa cuando cambia el entero. */
  private emitirZoom(zoom: number): void {
    const zoomEntero = Math.round(zoom);
    if (zoomEntero !== this.zoom()) this.zoomCambiado.emit(zoomEntero);
  }
}
