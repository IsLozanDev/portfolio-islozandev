import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { AccionesFormularioComponent, MensajeValidacionPipe, PanelLateralComponent } from '@vitrina/shared/ui';
import type { DetalleMonitor } from '../../models/comprobante-monitor';
import { aErrorFe, type ErrorFe } from '../../models/error-fe';
import { CODIGOS_ERROR_NOTA_CREDITO, MENSAJES_NOTA_CREDITO, NOMBRE_TIPO_ORIGEN } from '../../models/mensajes-nota-credito';
import {
  aCuerpoNotaCredito,
  LARGO_MAXIMO_MOTIVO_NOTA,
  LARGO_MINIMO_MOTIVO_NOTA,
  TIPOS_NOTA_CREDITO,
  type EdicionNotaCredito,
  type LineaLibre,
  type LineaMarcada,
  type NotaCreditoEmitida,
} from '../../models/nota-credito';
import { NotasCreditoCliente } from '../../services/notas-credito.cliente';
import { afectacionesDelOrigen, esEmitible, solicitudDe, totalesDeNota, validezDe } from '../../utils/armar-nota-credito';
import { formatoMonto, formatoPorcentaje } from '../../utils/monto';
import { tieneNotasPrevias, tipoInicial, tiposNotaDisponibles } from '../../utils/tipos-nota-disponibles';
import { LineasNotaComponent } from '../lineas-nota/lineas-nota.component';

export interface DatosPanelNotaCredito {
  /** Factura o boleta aceptada, con sus líneas y su saldo. */
  detalle: DetalleMonitor;
  /** El de `?tipo=`: abre con ese tipo si no está bloqueado. */
  tipoPedido: string | null;
}

export type ResultadoPanelNotaCredito = NotaCreditoEmitida;

/** Sin respuesta del servidor (red caída o CORS). */
const ESTADO_SIN_RESPUESTA = 0;
const PRIMER_ESTADO_DE_SERVIDOR = 500;

/** La clave del intento que falló sin saber si la nota se emitió, con el cuerpo que llevaba. */
interface IntentoPendiente {
  clave: string;
  cuerpo: string;
}

/** Contenido del panel lateral «Nota de crédito» (spec 58b; artboard FE-NotaCredito). */
@Component({
  selector: 'vit-panel-nota-credito',
  imports: [
    ReactiveFormsModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatSelectModule,
    AccionesFormularioComponent,
    MensajeValidacionPipe,
    PanelLateralComponent,
    LineasNotaComponent,
  ],
  templateUrl: './panel-nota-credito.component.html',
})
export class PanelNotaCreditoComponent {
  private readonly referencia = inject<MatDialogRef<PanelNotaCreditoComponent, ResultadoPanelNotaCredito>>(MatDialogRef);
  private readonly datos = inject<DatosPanelNotaCredito>(MAT_DIALOG_DATA);
  private readonly notasCredito = inject(NotasCreditoCliente);
  protected readonly detalle = this.datos.detalle;

  protected readonly mensajes = MENSAJES_NOTA_CREDITO;
  protected readonly maximoMotivo = LARGO_MAXIMO_MOTIVO_NOTA;
  private readonly saldo = this.detalle.saldo ?? this.detalle.total;
  protected readonly tipos = tiposNotaDisponibles(this.detalle.total, this.saldo);
  protected readonly nombreOrigen = NOMBRE_TIPO_ORIGEN[this.detalle.tipo] ?? '';
  protected readonly contexto = this.mensajes.modifica(this.nombreOrigen, this.detalle.numero, this.detalle.adquirente.nombre);
  protected readonly ayudaTipo = tieneNotasPrevias(this.detalle.total, this.saldo) ? this.mensajes.ayudaTipoBloqueado : this.mensajes.ayudaTipo;
  protected readonly origen = { total: formatoMonto(this.detalle.total, this.detalle.moneda), saldo: formatoMonto(this.saldo, this.detalle.moneda) };
  protected readonly textoIgv = this.mensajes.igv(formatoPorcentaje(this.detalle.tasaIgv));
  protected readonly ayudaSerie = this.mensajes.ayudaSerie(this.detalle.numero.charAt(0));

  protected readonly formulario = inject(NonNullableFormBuilder).group({
    tipoNota: [tipoInicial(this.datos.tipoPedido, this.tipos)],
    motivo: ['', [Validators.required, Validators.minLength(LARGO_MINIMO_MOTIVO_NOTA), Validators.maxLength(LARGO_MAXIMO_MOTIVO_NOTA)]],
    serie: [''],
  });
  private readonly valores = toSignal(this.formulario.valueChanges, { initialValue: this.formulario.getRawValue() });

  protected readonly marcadas = signal<readonly LineaMarcada[]>([]);
  protected readonly libre = signal<LineaLibre>({ descripcion: '', monto: '', afectacionIgv: this.afectacionInicial() });
  /** Aparece tras un 422 SERIE_AMBIGUA y desde entonces va en el cuerpo. */
  protected readonly pideSerie = signal(false);
  protected readonly emitiendo = signal(false);
  /** Franja arriba del cuerpo con el mensaje del último error; lo editado se conserva. */
  protected readonly error = signal<string | null>(null);
  private intentoPendiente: IntentoPendiente | null = null;

  protected readonly tipo = computed(() => TIPOS_NOTA_CREDITO.find((tipo) => tipo.codigo === this.valores().tipoNota) ?? TIPOS_NOTA_CREDITO[0]);
  private readonly serie = computed(() => {
    if (!this.pideSerie()) return null;
    return (this.valores().serie ?? '').trim().toUpperCase() || null;
  });
  private readonly edicion = computed<EdicionNotaCredito>(() => ({
    tipoNota: this.tipo().codigo,
    motivo: this.valores().motivo ?? '',
    marcadas: this.marcadas(),
    libre: this.libre(),
    serie: this.serie(),
  }));
  private readonly totales = computed(() => totalesDeNota(this.edicion(), this.detalle));
  private readonly validez = computed(() => validezDe(this.edicion(), this.detalle));
  protected readonly vistaTotales = computed(() => {
    const totales = this.totales();
    const moneda = this.detalle.moneda;
    return { valorVenta: formatoMonto(totales.valorVenta, moneda), igv: formatoMonto(totales.igv, moneda), total: formatoMonto(totales.total, moneda) };
  });
  protected readonly superaSaldo = computed(() => !this.validez().saldo);
  protected readonly emitible = computed(() => esEmitible(this.validez()) && (!this.pideSerie() || this.serie() !== null));
  protected readonly largoMotivo = computed(() => (this.valores().motivo ?? '').length);

  /** Cada tipo arma sus líneas distinto: lo marcado para otro tipo no sirve. */
  protected elegirTipo(): void {
    this.marcadas.set([]);
  }

  protected cerrar(): void {
    this.referencia.close();
  }

  protected async emitir(): Promise<void> {
    if (this.emitiendo() || !this.emitible()) return;
    const solicitud = solicitudDe(this.edicion(), this.detalle.lineas);
    const cuerpo = JSON.stringify(aCuerpoNotaCredito(solicitud));
    const clave = this.claveIdempotencia(cuerpo);
    this.emitiendo.set(true);
    this.error.set(null);
    try {
      this.referencia.close(await this.notasCredito.emitirNotaCredito(this.detalle.id, solicitud, clave));
    } catch (error) {
      this.mostrarError(aErrorFe(error), { clave, cuerpo });
    } finally {
      this.emitiendo.set(false);
    }
  }

  /** La misma clave solo si el intento anterior quedó sin respuesta conocida y el cuerpo no cambió: el back no duplica la nota. */
  private claveIdempotencia(cuerpo: string): string {
    if (this.intentoPendiente?.cuerpo === cuerpo) return this.intentoPendiente.clave;
    return crypto.randomUUID();
  }

  private mostrarError(error: ErrorFe, intento: IntentoPendiente): void {
    this.intentoPendiente = esSinRespuestaConocida(error) ? intento : null;
    if (error.codigo === CODIGOS_ERROR_NOTA_CREDITO.serieAmbigua) this.pideSerie.set(true);
    this.error.set(error.message);
  }

  /** Con una sola afectación en el origen, la línea libre la toma sin preguntar. */
  private afectacionInicial(): string {
    const afectaciones = afectacionesDelOrigen(this.detalle.lineas);
    return afectaciones.length === 1 ? afectaciones[0] : '';
  }
}

/** Red caída o 5xx: la nota pudo emitirse. */
function esSinRespuestaConocida(error: ErrorFe): boolean {
  return error.estado === ESTADO_SIN_RESPUESTA || (error.estado ?? 0) >= PRIMER_ESTADO_DE_SERVIDOR;
}
