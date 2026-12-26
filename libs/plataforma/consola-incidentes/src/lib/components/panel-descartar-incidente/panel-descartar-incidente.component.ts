import { Component, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MENSAJES_UI, PanelLateralComponent } from '@vitrina/shared/ui';
import type { DatosPanelIncidente } from '../../models/datos-panel';
import { LONGITUD_MAXIMA_MOTIVO_DESCARTE } from '../../models/limites-incidente';
import { MENSAJES_ACCIONES_INCIDENTE } from '../../models/mensajes-incidentes';
import { IncidentesCliente } from '../../services/incidentes.cliente';
import { guardarDesdePanel, type ResultadoPanelIncidente } from '../../utils/envio-de-panel';
import { mensajeDeError } from '../../utils/formulario-incidente';

/** `BORRADOR` → `DESCARTADO`: la rotura no afectó datos personales. Nunca corre plazo (spec 63). */
@Component({
  selector: 'vit-panel-descartar-incidente',
  imports: [ReactiveFormsModule, MatButtonModule, MatFormFieldModule, MatIconModule, MatInputModule, MatProgressSpinnerModule, PanelLateralComponent],
  templateUrl: './panel-descartar-incidente.component.html',
})
export class PanelDescartarIncidenteComponent {
  private readonly referencia = inject<MatDialogRef<PanelDescartarIncidenteComponent, ResultadoPanelIncidente>>(MatDialogRef);
  private readonly incidente = inject<DatosPanelIncidente>(MAT_DIALOG_DATA).incidente;
  private readonly incidentes = inject(IncidentesCliente);

  protected readonly mensajes = MENSAJES_ACCIONES_INCIDENTE;
  protected readonly textoCancelar = MENSAJES_UI.cancelar;
  protected readonly maximoMotivo = LONGITUD_MAXIMA_MOTIVO_DESCARTE;
  protected readonly mensajeDeError = mensajeDeError;
  protected readonly codigo = this.incidente.codigo;
  protected readonly formulario = new FormGroup({
    motivo: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(LONGITUD_MAXIMA_MOTIVO_DESCARTE)] }),
  });
  protected readonly guardando = signal(false);
  protected readonly franja = signal<string | null>(null);

  protected cerrar(): void {
    this.referencia.close();
  }

  protected guardar(): Promise<void> {
    const { motivo } = this.formulario.controls;
    return guardarDesdePanel(this.formulario, this.guardando, () => this.incidentes.descartar(this.incidente.id, motivo.value.trim()), {
      referencia: this.referencia,
      franja: this.franja,
      controles: {},
    });
  }
}
