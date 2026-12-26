import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { AccionesFormularioComponent, PanelLateralComponent } from '@vitrina/shared/ui';
import { aErrorArco } from '../../models/error-arco';
import { LONGITUD_MAXIMA_JUSTIFICACION, LONGITUD_MINIMA_JUSTIFICACION } from '../../models/limites-arco';
import { MENSAJES_PANEL_PRORROGAR, textoContador } from '../../models/mensajes-arco';
import { esErrorDelDetalle, type DatosPanelArco, type ResultadoPanelArco } from '../../models/resultado-panel-arco';
import { ArcoCliente } from '../../services/arco.cliente';
import { ERROR_API } from '../../utils/formulario-registro';
import { mensajeDeCampoArco } from '../../utils/mensaje-campo-arco';

/** Panel «Prorrogar» (spec 67): una sola vez por solicitud, con justificación; el vencimiento nuevo lo calcula la API. */
@Component({
  selector: 'vit-panel-prorrogar-arco',
  imports: [ReactiveFormsModule, MatFormFieldModule, MatIconModule, MatInputModule, AccionesFormularioComponent, PanelLateralComponent],
  templateUrl: './panel-prorrogar-arco.component.html',
})
export class PanelProrrogarArcoComponent {
  private readonly referencia = inject<MatDialogRef<PanelProrrogarArcoComponent, ResultadoPanelArco>>(MatDialogRef);
  private readonly solicitud = inject<DatosPanelArco>(MAT_DIALOG_DATA).solicitud;
  private readonly arco = inject(ArcoCliente);

  protected readonly mensajes = MENSAJES_PANEL_PRORROGAR;
  protected readonly maximoJustificacion = LONGITUD_MAXIMA_JUSTIFICACION;
  protected readonly mensajeDe = mensajeDeCampoArco;
  protected readonly numero = this.solicitud.numero;
  protected readonly grupo = new FormGroup({
    justificacion: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.minLength(LONGITUD_MINIMA_JUSTIFICACION), Validators.maxLength(LONGITUD_MAXIMA_JUSTIFICACION)],
    }),
  });
  protected readonly justificacion = this.grupo.controls.justificacion;
  private readonly texto = toSignal(this.justificacion.valueChanges, { initialValue: '' });
  protected readonly contador = computed(() => textoContador(this.texto().length, LONGITUD_MAXIMA_JUSTIFICACION));
  protected readonly guardando = signal(false);
  protected readonly error = signal<string | null>(null);

  protected cerrar(): void {
    this.referencia.close();
  }

  protected async prorrogar(): Promise<void> {
    if (this.guardando()) return;
    if (this.justificacion.invalid) {
      this.justificacion.markAsTouched();
      return;
    }

    this.guardando.set(true);
    this.error.set(null);
    try {
      const solicitud = await this.arco.prorrogar(this.solicitud.id, this.justificacion.value, this.solicitud.version);
      this.referencia.close({ tipo: 'hecho', solicitud });
    } catch (error) {
      this.mostrarError(error);
    } finally {
      this.guardando.set(false);
    }
  }

  private mostrarError(error: unknown): void {
    const errorArco = aErrorArco(error);
    if (esErrorDelDetalle(errorArco)) {
      this.referencia.close({ tipo: 'error', error: errorArco });
      return;
    }
    if (errorArco.campo !== 'justificacion') {
      this.error.set(errorArco.message);
      return;
    }
    this.justificacion.setErrors({ ...this.justificacion.errors, [ERROR_API]: errorArco.message });
    this.justificacion.markAsTouched();
  }
}
