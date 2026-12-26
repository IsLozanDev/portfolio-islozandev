import { Component, inject, signal } from '@angular/core';
import { ReactiveFormsModule } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { AccionesFormularioComponent, PanelLateralComponent } from '@vitrina/shared/ui';
import type { DatosPanelIncidente } from '../../models/datos-panel';
import { MENSAJES_ACCIONES_INCIDENTE } from '../../models/mensajes-incidentes';
import { IncidentesCliente } from '../../services/incidentes.cliente';
import { guardarDesdePanel, type ResultadoPanelIncidente } from '../../utils/envio-de-panel';
import { datosMedidasDe, grupoMedidas } from '../../utils/formulario-incidente';
import { CamposMedidasComponent } from '../campos-medidas/campos-medidas.component';

/** Categorías, titulares y medidas de un incidente abierto o notificado; la descripción y los tenants no cambian. */
@Component({
  selector: 'vit-panel-medidas-incidente',
  imports: [ReactiveFormsModule, MatIconModule, AccionesFormularioComponent, PanelLateralComponent, CamposMedidasComponent],
  templateUrl: './panel-medidas-incidente.component.html',
})
export class PanelMedidasIncidenteComponent {
  private readonly referencia = inject<MatDialogRef<PanelMedidasIncidenteComponent, ResultadoPanelIncidente>>(MatDialogRef);
  private readonly incidente = inject<DatosPanelIncidente>(MAT_DIALOG_DATA).incidente;
  private readonly incidentes = inject(IncidentesCliente);

  protected readonly mensajes = MENSAJES_ACCIONES_INCIDENTE;
  protected readonly codigo = this.incidente.codigo;
  protected readonly formulario = grupoMedidas(this.incidente);
  protected readonly guardando = signal(false);
  protected readonly franja = signal<string | null>(null);

  protected cerrar(): void {
    this.referencia.close();
  }

  protected guardar(): Promise<void> {
    return guardarDesdePanel(this.formulario, this.guardando, () => this.incidentes.actualizarMedidas(this.incidente.id, datosMedidasDe(this.formulario)), {
      referencia: this.referencia,
      franja: this.franja,
      controles: {},
    });
  }
}
