import { Component, computed, effect, inject, input, output, signal } from '@angular/core';
import type { FormControl } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { ArchivoCargaComponent, ArchivosCliente, type ArchivoDisponible } from '@vitrina/plataforma/archivos-ui';
import { ChipEstadoComponent } from '@vitrina/shared/ui';
import { MENSAJES_MARCA } from '../../models/mensajes-sitio';

/** Tipo de entidad con el que ARC asocia los archivos de la marca; el mismo que audita `cms`. */
export const ENTIDAD_ARCHIVO_SITIO = 'cms_sitio';

/**
 * Logo o favicon del sitio: miniatura, «Quitar» y zona de carga. El archivo subido o quitado queda en el control como
 * cambio pendiente hasta «Guardar cambios» (patrón del 17d).
 */
@Component({
  selector: 'vit-campo-archivo-marca',
  imports: [MatButtonModule, MatIconModule, ArchivoCargaComponent, ChipEstadoComponent],
  templateUrl: './campo-archivo-marca.component.html',
})
export class CampoArchivoMarcaComponent {
  private readonly archivos = inject(ArchivosCliente);

  readonly control = input.required<FormControl<string | null>>();
  readonly sitioId = input.required<string>();
  readonly categoria = input.required<string>();
  readonly etiqueta = input.required<string>();
  readonly ayuda = input.required<string>();
  /** El archivo guardado en el sitio y su URL firmada, tal como los trajo la API. */
  readonly guardadoId = input<string | null>(null);
  readonly urlGuardada = input<string | null>(null);
  readonly editable = input<boolean>(false);
  readonly campo = input.required<string>();
  /** La miniatura que se ve, guardada o pendiente: la vista previa usa la misma. */
  readonly urlMostrada = output<string | null>();

  protected readonly mensajes = MENSAJES_MARCA;
  protected readonly entidadTipo = ENTIDAD_ARCHIVO_SITIO;
  /** Cambia para volver a crear la zona de carga: así queda vacía después de subir o quitar. */
  protected readonly reinicioZona = signal(0);
  protected readonly elegidoId = signal<string | null>(null);
  private readonly urlElegida = signal<string | null>(null);

  protected readonly pendiente = computed(() => this.elegidoId() !== null && this.elegidoId() !== this.guardadoId());
  protected readonly porQuitar = computed(() => this.guardadoId() !== null && this.elegidoId() === null);
  protected readonly url = computed(() => {
    if (this.pendiente()) return this.urlElegida();
    return this.elegidoId() ? this.urlGuardada() : null;
  });

  constructor() {
    effect((alLimpiar) => {
      const control = this.control();
      this.elegidoId.set(control.value);
      const suscripcion = control.valueChanges.subscribe((valor) => this.elegidoId.set(valor));
      alLimpiar(() => suscripcion.unsubscribe());
    });
    effect(() => this.urlMostrada.emit(this.url()));
  }

  protected async alQuedarDisponible(archivo: ArchivoDisponible): Promise<void> {
    this.elegir(archivo.archivoId);
    this.reinicioZona.update((reinicio) => reinicio + 1);
    this.urlElegida.set(await this.urlDe(archivo.archivoId));
  }

  protected quitar(): void {
    this.elegir(null);
    this.urlElegida.set(null);
  }

  private elegir(archivoId: string | null): void {
    const control = this.control();
    control.setValue(archivoId);
    control.markAsDirty();
  }

  /** Sin permiso de descarga o si ARC aún no lo entrega, sin miniatura: el cambio sigue pendiente igual. */
  private async urlDe(archivoId: string): Promise<string | null> {
    try {
      return (await this.archivos.urlDescarga(archivoId)).url;
    } catch {
      return null;
    }
  }
}
