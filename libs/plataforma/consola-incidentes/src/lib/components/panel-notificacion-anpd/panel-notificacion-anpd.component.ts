import { Component, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { AccionesFormularioComponent, AvisosService, PanelLateralComponent } from '@vitrina/shared/ui';
import type { DatosPanelIncidente } from '../../models/datos-panel';
import { LONGITUD_MAXIMA_JUSTIFICACION } from '../../models/limites-incidente';
import { MENSAJES_ACCIONES_INCIDENTE, MENSAJES_VALIDACION_INCIDENTE } from '../../models/mensajes-incidentes';
import { IncidentesCliente } from '../../services/incidentes.cliente';
import { guardarDesdePanel, type ResultadoPanelIncidente } from '../../utils/envio-de-panel';
import { instanteEnLima } from '../../utils/fecha-hora-lima';
import { ERRORES_INCIDENTE, grupoFechaHora, instanteDe, mensajeDeError } from '../../utils/formulario-incidente';
import { CampoFechaHoraComponent } from '../campo-fecha-hora/campo-fecha-hora.component';

const VALIDAR_LARGO_JUSTIFICACION = Validators.maxLength(LONGITUD_MAXIMA_JUSTIFICACION);

/**
 * Notificación a la ANPD de un incidente `ABIERTO`. Si pasa de `vence_en`, la justificación aparece y es obligatoria
 * (queda `NOTIFICADO_FUERA_DE_PLAZO`). Antes de enviar se confirma: no se puede deshacer (TR-RNF-021).
 */
@Component({
  selector: 'vit-panel-notificacion-anpd',
  imports: [ReactiveFormsModule, MatFormFieldModule, MatIconModule, MatInputModule, AccionesFormularioComponent, PanelLateralComponent, CampoFechaHoraComponent],
  templateUrl: './panel-notificacion-anpd.component.html',
})
export class PanelNotificacionAnpdComponent {
  private readonly referencia = inject<MatDialogRef<PanelNotificacionAnpdComponent, ResultadoPanelIncidente>>(MatDialogRef);
  private readonly incidente = inject<DatosPanelIncidente>(MAT_DIALOG_DATA).incidente;
  private readonly incidentes = inject(IncidentesCliente);
  private readonly avisos = inject(AvisosService);

  protected readonly mensajes = MENSAJES_ACCIONES_INCIDENTE;
  protected readonly maximoJustificacion = LONGITUD_MAXIMA_JUSTIFICACION;
  protected readonly codigo = this.incidente.codigo;
  protected readonly formulario = new FormGroup({
    notificacion: grupoFechaHora(null, this.incidente.fechaConocimiento),
    justificacion: new FormControl('', { nonNullable: true, validators: VALIDAR_LARGO_JUSTIFICACION }),
  });
  protected readonly tardia = signal(false);
  protected readonly guardando = signal(false);
  protected readonly franja = signal<string | null>(null);

  constructor() {
    this.formulario.controls.notificacion.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => this.revisarPlazo());
  }

  protected mensajeJustificacion(): string | null {
    const errores = this.formulario.controls.justificacion.errors;
    return errores?.['required'] ? MENSAJES_VALIDACION_INCIDENTE.justificacionTardia : mensajeDeError(errores);
  }

  protected cerrar(): void {
    this.referencia.close();
  }

  protected async guardar(): Promise<void> {
    if (this.formulario.valid && !(await this.confirmado())) return;
    const { notificacion, justificacion } = this.formulario.controls;
    await guardarDesdePanel(
      this.formulario,
      this.guardando,
      () => this.incidentes.notificarAnpd(this.incidente.id, { notificadoEn: instanteDe(notificacion), justificacion: this.tardia() ? justificacion.value.trim() : null }),
      { referencia: this.referencia, franja: this.franja, controles: { notificadoEn: notificacion.controls.hora, justificacion } },
    );
    if (justificacion.hasError(ERRORES_INCIDENTE.api)) this.tardia.set(true);
  }

  private confirmado(): Promise<boolean> {
    return this.avisos.confirmar({ titulo: this.mensajes.confirmarNotificacion, texto: this.mensajes.textoConfirmarNotificacion, textoConfirmar: this.mensajes.notificar });
  }

  /** La justificación solo existe y se exige cuando la fecha elegida pasa de `vence_en`. */
  private revisarPlazo(): void {
    const { fecha, hora } = this.formulario.controls.notificacion.getRawValue();
    const instante = instanteEnLima(fecha, hora);
    const tardia = instante !== null && this.incidente.venceEn !== null && instante.getTime() > this.incidente.venceEn.getTime();
    if (tardia === this.tardia()) return;
    this.tardia.set(tardia);
    const justificacion = this.formulario.controls.justificacion;
    justificacion.setValidators(tardia ? [Validators.required, VALIDAR_LARGO_JUSTIFICACION] : VALIDAR_LARGO_JUSTIFICACION);
    justificacion.updateValueAndValidity();
  }
}
