import { Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { AccionesFormularioComponent, MensajeValidacionPipe, PanelLateralComponent } from '@vitrina/shared/ui';
import { aErrorCms } from '../../models/error-cms';
import { MENSAJES_DOMINIO_PROPIO } from '../../models/mensajes-sitio';
import type { DominioSitio } from '../../models/sitio';
import { SitiosCliente } from '../../services/sitios.cliente';
import { ERROR_HOST, normalizarHost, validarHost } from '../../utils/validar-host';

export interface DatosPanelDominioPropio {
  sitioId: string;
  /** «donlucho.sazonpos.pe»: donde sigue el sitio mientras se verifica. */
  subdominio: string;
  /** «sazonpos.pe»: el dominio propio no puede caer bajo él. */
  dominioBase: string;
}

/** Contenido del panel lateral «Agregar dominio propio» (spec 83b, UI de TR-RF-118). Devuelve el dominio registrado. */
@Component({
  selector: 'vit-panel-dominio-propio',
  imports: [ReactiveFormsModule, MatFormFieldModule, MatInputModule, AccionesFormularioComponent, MensajeValidacionPipe, PanelLateralComponent],
  templateUrl: './panel-dominio-propio.component.html',
})
export class PanelDominioPropioComponent {
  private readonly referencia = inject<MatDialogRef<PanelDominioPropioComponent, DominioSitio>>(MatDialogRef);
  private readonly sitios = inject(SitiosCliente);

  protected readonly datos = inject<DatosPanelDominioPropio>(MAT_DIALOG_DATA);
  protected readonly mensajes = MENSAJES_DOMINIO_PROPIO;
  protected readonly formulario = inject(NonNullableFormBuilder).group({
    host: ['', [Validators.required, validarHost]],
  });
  protected readonly guardando = signal(false);
  protected readonly error = signal<string | null>(null);

  protected errorFormato(): boolean {
    return this.formulario.controls.host.hasError(ERROR_HOST);
  }

  protected async agregar(): Promise<void> {
    if (this.guardando()) return;
    if (this.formulario.invalid) {
      this.formulario.markAllAsTouched();
      return;
    }
    this.guardando.set(true);
    this.error.set(null);
    try {
      const host = normalizarHost(this.formulario.getRawValue().host);
      this.referencia.close(await this.sitios.registrarDominio(this.datos.sitioId, host));
    } catch (error) {
      this.error.set(aErrorCms(error).message);
    } finally {
      this.guardando.set(false);
    }
  }

  protected cerrar(): void {
    this.referencia.close();
  }
}
