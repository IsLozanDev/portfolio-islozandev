import { Component, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { AccionesFormularioComponent, PanelLateralComponent } from '@vitrina/shared/ui';
import { LONGITUD_MAXIMA_DESCRIPCION } from '../../models/limites-incidente';
import { MENSAJES_ACCIONES_INCIDENTE } from '../../models/mensajes-incidentes';
import type { TenantElegible } from '../../models/tenant-elegible';
import { IncidentesCliente } from '../../services/incidentes.cliente';
import { guardarDesdePanel, type ResultadoPanelIncidente } from '../../utils/envio-de-panel';
import { datosMedidasDe, grupoFechaHora, grupoMedidas, instanteDe, mensajeDeError } from '../../utils/formulario-incidente';
import { CampoFechaHoraComponent } from '../campo-fecha-hora/campo-fecha-hora.component';
import { CampoTenantsComponent } from '../campo-tenants/campo-tenants.component';
import { CamposMedidasComponent } from '../campos-medidas/campos-medidas.component';

/** Registro manual de un incidente: queda `ABIERTO` y el plazo corre desde la fecha de conocimiento (spec 63). */
@Component({
  selector: 'vit-panel-registrar-incidente',
  imports: [
    ReactiveFormsModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    AccionesFormularioComponent,
    PanelLateralComponent,
    CampoFechaHoraComponent,
    CampoTenantsComponent,
    CamposMedidasComponent,
  ],
  templateUrl: './panel-registrar-incidente.component.html',
})
export class PanelRegistrarIncidenteComponent {
  private readonly referencia = inject<MatDialogRef<PanelRegistrarIncidenteComponent, ResultadoPanelIncidente>>(MatDialogRef);
  private readonly incidentes = inject(IncidentesCliente);

  protected readonly mensajes = MENSAJES_ACCIONES_INCIDENTE;
  protected readonly maximoDescripcion = LONGITUD_MAXIMA_DESCRIPCION;
  protected readonly mensajeDeError = mensajeDeError;
  protected readonly formulario = new FormGroup({
    conocimiento: grupoFechaHora(null),
    descripcion: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(LONGITUD_MAXIMA_DESCRIPCION)] }),
    tenants: new FormControl<TenantElegible[]>([], { nonNullable: true, validators: Validators.required }),
    medidas: grupoMedidas(null),
  });
  protected readonly guardando = signal(false);
  protected readonly franja = signal<string | null>(null);

  protected cerrar(): void {
    this.referencia.close();
  }

  protected guardar(): Promise<void> {
    const { conocimiento, descripcion, tenants, medidas } = this.formulario.controls;
    return guardarDesdePanel(
      this.formulario,
      this.guardando,
      () =>
        this.incidentes.registrar({
          fechaConocimiento: instanteDe(conocimiento),
          descripcion: descripcion.value.trim(),
          tenantsAfectados: tenants.value.map((tenant) => tenant.id),
          ...datosMedidasDe(medidas),
        }),
      { referencia: this.referencia, franja: this.franja, controles: { fechaConocimiento: conocimiento.controls.hora, tenantsAfectados: tenants } },
    );
  }
}
