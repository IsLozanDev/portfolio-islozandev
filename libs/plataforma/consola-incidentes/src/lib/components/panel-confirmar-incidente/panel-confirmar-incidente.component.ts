import { Component, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { AccionesFormularioComponent, PanelLateralComponent } from '@vitrina/shared/ui';
import type { DatosPanelIncidente } from '../../models/datos-panel';
import { LONGITUD_MAXIMA_DESCRIPCION } from '../../models/limites-incidente';
import { MENSAJES_ACCIONES_INCIDENTE } from '../../models/mensajes-incidentes';
import { IncidentesCliente } from '../../services/incidentes.cliente';
import { guardarDesdePanel, type ResultadoPanelIncidente } from '../../utils/envio-de-panel';
import { datosMedidasDe, grupoFechaHora, grupoMedidas, instanteDe, mensajeDeError } from '../../utils/formulario-incidente';
import { CampoFechaHoraComponent } from '../campo-fecha-hora/campo-fecha-hora.component';
import { CamposMedidasComponent } from '../campos-medidas/campos-medidas.component';

/** `BORRADOR` → `ABIERTO`: se fija la fecha de conocimiento y desde ahí corren las 48 h (spec 63). */
@Component({
  selector: 'vit-panel-confirmar-incidente',
  imports: [
    ReactiveFormsModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    AccionesFormularioComponent,
    PanelLateralComponent,
    CampoFechaHoraComponent,
    CamposMedidasComponent,
  ],
  templateUrl: './panel-confirmar-incidente.component.html',
})
export class PanelConfirmarIncidenteComponent {
  private readonly referencia = inject<MatDialogRef<PanelConfirmarIncidenteComponent, ResultadoPanelIncidente>>(MatDialogRef);
  private readonly incidente = inject<DatosPanelIncidente>(MAT_DIALOG_DATA).incidente;
  private readonly incidentes = inject(IncidentesCliente);

  protected readonly mensajes = MENSAJES_ACCIONES_INCIDENTE;
  protected readonly maximoDescripcion = LONGITUD_MAXIMA_DESCRIPCION;
  protected readonly mensajeDeError = mensajeDeError;
  protected readonly codigo = this.incidente.codigo;
  protected readonly formulario = new FormGroup({
    conocimiento: grupoFechaHora(this.incidente.fechaConocimiento),
    descripcion: new FormControl(this.incidente.descripcion, {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(LONGITUD_MAXIMA_DESCRIPCION)],
    }),
    medidas: grupoMedidas(this.incidente),
  });
  protected readonly guardando = signal(false);
  protected readonly franja = signal<string | null>(null);

  protected cerrar(): void {
    this.referencia.close();
  }

  protected guardar(): Promise<void> {
    const { conocimiento, descripcion, medidas } = this.formulario.controls;
    return guardarDesdePanel(
      this.formulario,
      this.guardando,
      () =>
        this.incidentes.confirmar(this.incidente.id, {
          fechaConocimiento: instanteDe(conocimiento),
          descripcion: descripcion.value.trim(),
          ...datosMedidasDe(medidas),
        }),
      { referencia: this.referencia, franja: this.franja, controles: { fechaConocimiento: conocimiento.controls.hora } },
    );
  }
}
