import { Component, computed, effect, inject, input, signal } from '@angular/core';
import { ReactiveFormsModule, type FormControl } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { ArchivoCargaComponent, type ArchivoDisponible } from '@vitrina/plataforma/archivos-ui';
import { MENSAJES_FORMULARIO_BLOQUE } from '../../models/mensajes-pagina';
import { MensajeBloquePipe } from '../../pipes/mensaje-bloque.pipe';
import { ImagenesPaginaService } from '../../services/imagenes-pagina.service';
import { LIMITES_BLOQUE } from '../../utils/formularios-bloque';

/** Como los valida `cms` al guardar (spec 84): imagen de ARC asociada a la página. */
export const CATEGORIA_IMAGEN_PAGINA = 'CMS_IMAGEN';
export const ENTIDAD_ARCHIVO_PAGINA = 'CMS_PAGINA';

/** Imagen de un bloque: miniatura, zona de carga y texto alternativo. El archivo subido queda en el control. */
@Component({
  selector: 'vit-campo-imagen',
  imports: [ReactiveFormsModule, MatButtonModule, MatFormFieldModule, MatIconModule, MatInputModule, ArchivoCargaComponent, MensajeBloquePipe],
  templateUrl: './campo-imagen.component.html',
})
export class CampoImagenComponent {
  private readonly imagenes = inject(ImagenesPaginaService);

  readonly archivoId = input.required<FormControl<string>>();
  readonly alt = input.required<FormControl<string>>();
  readonly paginaId = input.required<string>();
  readonly etiqueta = input.required<string>();
  /** Sin «Quitar» cuando la imagen es parte de un ítem que se quita entero, como en la galería. */
  readonly conQuitar = input(true);
  /** Dentro de la tarjeta de un ítem, sin borde ni relleno propios: así sus campos se alinean con los del ítem. */
  readonly anidado = input(false);

  protected readonly mensajes = MENSAJES_FORMULARIO_BLOQUE;
  protected readonly categoria = CATEGORIA_IMAGEN_PAGINA;
  protected readonly entidadTipo = ENTIDAD_ARCHIVO_PAGINA;
  protected readonly longitudMaximaAlt = LIMITES_BLOQUE.alt;
  /** Cambia para volver a crear la zona de carga: así queda vacía después de subir. */
  protected readonly reinicioZona = signal(0);
  private readonly elegidoId = signal<string>('');
  protected readonly url = computed(() => this.imagenes.urls()[this.elegidoId()] ?? null);
  protected readonly elegido = computed(() => this.elegidoId() !== '');
  /** Con imagen, la zona de carga se abre con «Cambiar»; sin imagen está siempre. */
  protected readonly cambiando = signal(false);
  protected readonly conZona = computed(() => !this.elegido() || this.cambiando());

  constructor() {
    effect((alLimpiar) => {
      const control = this.archivoId();
      this.elegidoId.set(control.value);
      const suscripcion = control.valueChanges.subscribe((valor) => this.elegidoId.set(valor));
      alLimpiar(() => suscripcion.unsubscribe());
    });
  }

  protected async alQuedarDisponible(archivo: ArchivoDisponible): Promise<void> {
    this.elegir(archivo.archivoId);
    this.cambiando.set(false);
    this.reinicioZona.update((reinicio) => reinicio + 1);
    await this.imagenes.registrar(archivo.archivoId);
  }

  protected quitar(): void {
    this.elegir('');
    this.alt().setValue('');
  }

  private elegir(archivoId: string): void {
    this.archivoId().setValue(archivoId);
    this.archivoId().markAsDirty();
    this.alt().markAsTouched();
  }
}
