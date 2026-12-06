import { Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { AccionesFormularioComponent, MensajeValidacionPipe, PanelLateralComponent } from '@vitrina/shared/ui';
import { catchError, debounceTime, distinctUntilChanged, map, of, startWith, switchMap, tap, type Observable } from 'rxjs';
import { aErrorCms } from '../../models/error-cms';
import { CODIGOS_ERROR_CMS, MENSAJES_CREAR_SITIO } from '../../models/mensajes-sitio';
import type { ProductoConSitio, Sitio } from '../../models/sitio';
import { SitiosCliente } from '../../services/sitios.cliente';
import { esSubdominioValido, ERROR_SUBDOMINIO, LONGITUD_MAXIMA_SUBDOMINIO, validarSubdominio } from '../../utils/validar-subdominio';

/** Espera tras dejar de escribir antes de consultar la disponibilidad. */
export const ESPERA_DISPONIBILIDAD_MS = 400;

export interface DatosPanelCrearSitio {
  /** Los de `productos-con-sitio`: nunca vacío (sin productos no se ofrece crear). */
  productos: readonly ProductoConSitio[];
}

export type EstadoDisponibilidad = 'consultando' | 'disponible' | 'no-disponible';

/** Contenido del panel lateral «Crear sitio» (spec 83b, UI de TR-RF-117). Devuelve el sitio creado. */
@Component({
  selector: 'vit-panel-crear-sitio',
  imports: [ReactiveFormsModule, MatFormFieldModule, MatIconModule, MatInputModule, MatSelectModule, AccionesFormularioComponent, MensajeValidacionPipe, PanelLateralComponent],
  templateUrl: './panel-crear-sitio.component.html',
})
export class PanelCrearSitioComponent {
  private readonly referencia = inject<MatDialogRef<PanelCrearSitioComponent, Sitio>>(MatDialogRef);
  private readonly sitios = inject(SitiosCliente);

  protected readonly mensajes = MENSAJES_CREAR_SITIO;
  protected readonly longitudMaxima = LONGITUD_MAXIMA_SUBDOMINIO;
  protected readonly productos = inject<DatosPanelCrearSitio>(MAT_DIALOG_DATA).productos;
  protected readonly formulario = inject(NonNullableFormBuilder).group({
    productoCodigo: [this.productos[0].productoCodigo, Validators.required],
    subdominio: ['', [Validators.required, validarSubdominio]],
  });
  protected readonly guardando = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly disponibilidad = signal<EstadoDisponibilidad | null>(null);

  private readonly productoCodigo = toSignal(this.formulario.controls.productoCodigo.valueChanges, { initialValue: this.formulario.controls.productoCodigo.value });
  private readonly subdominio = toSignal(this.formulario.controls.subdominio.valueChanges, { initialValue: '' });

  protected readonly productoElegido = computed(() => this.productos.find((producto) => producto.productoCodigo === this.productoCodigo()) ?? this.productos[0]);
  protected readonly sufijo = computed(() => `.${this.productoElegido().dominioBase}`);
  protected readonly direccion = computed(() => `${this.subdominio()}${this.sufijo()}`);

  constructor() {
    const campoSubdominio = this.formulario.controls.subdominio;
    campoSubdominio.valueChanges
      .pipe(
        // El error de formato se ve mientras escribe, no recién al salir del campo.
        tap(() => campoSubdominio.markAsTouched()),
        tap((subdominio) => this.disponibilidad.set(esSubdominioValido(subdominio) ? 'consultando' : null)),
        debounceTime(ESPERA_DISPONIBILIDAD_MS),
        distinctUntilChanged(),
        switchMap((subdominio) => this.consultarDisponibilidad(subdominio)),
        takeUntilDestroyed(),
      )
      .subscribe((estado) => this.disponibilidad.set(estado));
  }

  protected errorFormato(): boolean {
    return this.formulario.controls.subdominio.hasError(ERROR_SUBDOMINIO);
  }

  protected puedeCrear(): boolean {
    return this.formulario.valid && this.disponibilidad() === 'disponible';
  }

  protected async crear(): Promise<void> {
    if (this.guardando() || !this.puedeCrear()) return;
    this.guardando.set(true);
    this.error.set(null);
    const { productoCodigo, subdominio } = this.formulario.getRawValue();
    try {
      this.referencia.close(await this.sitios.crear({ producto_codigo: productoCodigo, subdominio }));
    } catch (error) {
      this.mostrarError(error);
    } finally {
      this.guardando.set(false);
    }
  }

  protected cerrar(): void {
    this.referencia.close();
  }

  private consultarDisponibilidad(subdominio: string): Observable<EstadoDisponibilidad | null> {
    if (!esSubdominioValido(subdominio)) return of(null);
    return this.sitios.observarDisponibilidad(subdominio).pipe(
      map((respuesta): EstadoDisponibilidad => (respuesta.disponible ? 'disponible' : 'no-disponible')),
      startWith<EstadoDisponibilidad>('consultando'),
      catchError((error: unknown) => {
        this.error.set(aErrorCms(error).message);
        return of(null);
      }),
    );
  }

  /** Otro tenant pudo tomar el subdominio entre la consulta y el alta: se marca como no disponible. */
  private mostrarError(error: unknown): void {
    const errorCms = aErrorCms(error);
    if (errorCms.codigo === CODIGOS_ERROR_CMS.subdominioNoDisponible) {
      this.disponibilidad.set('no-disponible');
      return;
    }
    this.error.set(errorCms.message);
  }
}
