import { Component, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators, type ValidationErrors } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { AccionesFormularioComponent, MensajeValidacionPipe, PanelLateralComponent } from '@vitrina/shared/ui';
import { aErrorCms } from '../../models/error-cms';
import { CODIGOS_ERROR_PAGINA, MENSAJES_CREAR_PAGINA, MENSAJES_SLUG } from '../../models/mensajes-pagina';
import type { PaginaDetalle } from '../../models/pagina';
import { PaginasCliente } from '../../services/paginas.cliente';
import { LONGITUD_MAXIMA_SLUG, proponerSlug, validadorSlug } from '../../utils/slug';

/** Los mismos límites que la API (spec 84). */
export const LONGITUD_MINIMA_TITULO = 3;
export const LONGITUD_MAXIMA_TITULO = 120;
const ERROR_SLUG_EN_USO = 'enUso';

export interface DatosPanelCrearPagina {
  sitioId: string;
  /** Para mostrar «donlucho.sazonpos.pe/slug». */
  host: string;
}

/** Contenido del panel lateral «Crear página» (spec 84b). Devuelve la página creada. */
@Component({
  selector: 'vit-panel-crear-pagina',
  imports: [ReactiveFormsModule, MatFormFieldModule, MatInputModule, AccionesFormularioComponent, MensajeValidacionPipe, PanelLateralComponent],
  templateUrl: './panel-crear-pagina.component.html',
})
export class PanelCrearPaginaComponent {
  private readonly referencia = inject<MatDialogRef<PanelCrearPaginaComponent, PaginaDetalle>>(MatDialogRef);
  private readonly paginas = inject(PaginasCliente);
  private readonly datos = inject<DatosPanelCrearPagina>(MAT_DIALOG_DATA);

  protected readonly mensajes = MENSAJES_CREAR_PAGINA;
  protected readonly host = this.datos.host;
  protected readonly longitudMaximaTitulo = LONGITUD_MAXIMA_TITULO;
  protected readonly longitudMaximaSlug = LONGITUD_MAXIMA_SLUG;
  protected readonly formulario = inject(NonNullableFormBuilder).group({
    titulo: ['', [Validators.required, Validators.minLength(LONGITUD_MINIMA_TITULO), Validators.maxLength(LONGITUD_MAXIMA_TITULO)]],
    slug: ['', validadorSlug],
  });
  protected readonly slug = toSignal(this.formulario.controls.slug.valueChanges, { initialValue: '' });
  protected readonly guardando = signal(false);
  protected readonly error = signal<string | null>(null);

  /** El slug sigue al título hasta que el usuario lo escribe. */
  private slugEditado = false;

  constructor() {
    this.formulario.controls.titulo.valueChanges.pipe(takeUntilDestroyed()).subscribe((titulo) => {
      if (!this.slugEditado) this.formulario.controls.slug.setValue(proponerSlug(titulo));
    });
  }

  protected editarSlug(): void {
    this.slugEditado = true;
    this.formulario.controls.slug.markAsTouched();
  }

  protected mensajeSlug(errores: ValidationErrors | null): string {
    if (!errores) return '';
    if (errores[ERROR_SLUG_EN_USO]) return MENSAJES_SLUG[ERROR_SLUG_EN_USO];
    return MENSAJES_SLUG[errores['slug'] as string] ?? '';
  }

  protected async crear(): Promise<void> {
    this.formulario.markAllAsTouched();
    if (this.guardando() || this.formulario.invalid) return;
    this.guardando.set(true);
    this.error.set(null);
    const { titulo, slug } = this.formulario.getRawValue();
    try {
      this.referencia.close(await this.paginas.crear(this.datos.sitioId, { titulo: titulo.trim(), slug }));
    } catch (error) {
      this.mostrarError(error);
    } finally {
      this.guardando.set(false);
    }
  }

  protected cerrar(): void {
    this.referencia.close();
  }

  /** TR-CA-293: el slug repetido se marca bajo su campo y el panel sigue abierto. */
  private mostrarError(error: unknown): void {
    const errorCms = aErrorCms(error);
    if (errorCms.codigo !== CODIGOS_ERROR_PAGINA.slugEnUso) {
      this.error.set(errorCms.message);
      return;
    }
    const campoSlug = this.formulario.controls.slug;
    campoSlug.setErrors({ ...campoSlug.errors, [ERROR_SLUG_EN_USO]: true });
    campoSlug.markAsTouched();
  }
}
