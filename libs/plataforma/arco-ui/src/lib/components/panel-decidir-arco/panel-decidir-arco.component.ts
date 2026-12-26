import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { AccionesFormularioComponent, AvisosService, PanelLateralComponent } from '@vitrina/shared/ui';
import { ETIQUETAS_DECISION_ARCO, type DecisionArco } from '../../models/derechos-arco';
import { aErrorArco } from '../../models/error-arco';
import { LONGITUD_MAXIMA_FUNDAMENTO, LONGITUD_MINIMA_FUNDAMENTO } from '../../models/limites-arco';
import { MENSAJES_PANEL_DECIDIR, textoConfirmarDecision, textoContador } from '../../models/mensajes-arco';
import { esErrorDelDetalle, type DatosPanelArco, type ResultadoPanelArco } from '../../models/resultado-panel-arco';
import { ArcoCliente } from '../../services/arco.cliente';
import { decisionesPermitidas, tieneAporteEnError } from '../../utils/acciones-arco';
import { ERROR_API } from '../../utils/formulario-registro';
import { mensajeDeCampoArco } from '../../utils/mensaje-campo-arco';

const DECISION_QUE_RESPONDE: DecisionArco = 'IMPROCEDENTE';

/** Panel «Decidir» (spec 67): decisión y fundamento, con confirmación porque no se deshace (TR-RNF-021). */
@Component({
  selector: 'vit-panel-decidir-arco',
  imports: [ReactiveFormsModule, MatFormFieldModule, MatIconModule, MatInputModule, MatSelectModule, AccionesFormularioComponent, PanelLateralComponent],
  templateUrl: './panel-decidir-arco.component.html',
})
export class PanelDecidirArcoComponent {
  private readonly referencia = inject<MatDialogRef<PanelDecidirArcoComponent, ResultadoPanelArco>>(MatDialogRef);
  private readonly solicitud = inject<DatosPanelArco>(MAT_DIALOG_DATA).solicitud;
  private readonly arco = inject(ArcoCliente);
  private readonly avisos = inject(AvisosService);

  protected readonly mensajes = MENSAJES_PANEL_DECIDIR;
  protected readonly maximoFundamento = LONGITUD_MAXIMA_FUNDAMENTO;
  protected readonly mensajeDe = mensajeDeCampoArco;
  protected readonly numero = this.solicitud.numero;
  protected readonly conAporteEnError = tieneAporteEnError(this.solicitud.aportes);
  protected readonly decisiones = decisionesPermitidas(this.solicitud.aportes).map((decision) => ({ valor: decision, etiqueta: ETIQUETAS_DECISION_ARCO[decision] }));

  protected readonly grupo = new FormGroup({
    decision: new FormControl<DecisionArco | null>(null, Validators.required),
    fundamento: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.minLength(LONGITUD_MINIMA_FUNDAMENTO), Validators.maxLength(LONGITUD_MAXIMA_FUNDAMENTO)],
    }),
  });
  private readonly valores = toSignal(this.grupo.valueChanges, { initialValue: this.grupo.getRawValue() });
  protected readonly responde = computed(() => this.valores().decision === DECISION_QUE_RESPONDE);
  protected readonly contador = computed(() => textoContador(this.valores().fundamento?.length ?? 0, LONGITUD_MAXIMA_FUNDAMENTO));
  protected readonly guardando = signal(false);
  protected readonly error = signal<string | null>(null);

  protected cerrar(): void {
    this.referencia.close();
  }

  protected async decidir(): Promise<void> {
    const { decision, fundamento } = this.grupo.getRawValue();
    if (this.guardando()) return;
    if (this.grupo.invalid || !decision) {
      this.grupo.markAllAsTouched();
      return;
    }
    if (!(await this.confirmar(decision))) return;

    this.guardando.set(true);
    this.error.set(null);
    try {
      const solicitud = await this.arco.decidir(this.solicitud.id, { decision, fundamento, version: this.solicitud.version });
      this.referencia.close({ tipo: 'hecho', solicitud });
    } catch (error) {
      this.mostrarError(error);
    } finally {
      this.guardando.set(false);
    }
  }

  private confirmar(decision: DecisionArco): Promise<boolean> {
    return this.avisos.confirmar({
      titulo: textoConfirmarDecision(ETIQUETAS_DECISION_ARCO[decision]),
      texto: decision === DECISION_QUE_RESPONDE ? this.mensajes.textoConfirmarImprocedente : this.mensajes.textoConfirmar,
      textoConfirmar: this.mensajes.guardar,
    });
  }

  private mostrarError(error: unknown): void {
    const errorArco = aErrorArco(error);
    if (esErrorDelDetalle(errorArco)) {
      this.referencia.close({ tipo: 'error', error: errorArco });
      return;
    }
    if (errorArco.campo !== 'fundamento') {
      this.error.set(errorArco.message);
      return;
    }
    const fundamento = this.grupo.controls.fundamento;
    fundamento.setErrors({ ...fundamento.errors, [ERROR_API]: errorArco.message });
    fundamento.markAsTouched();
  }
}
