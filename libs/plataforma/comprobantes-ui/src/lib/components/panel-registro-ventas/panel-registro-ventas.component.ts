import { Component, computed, DOCUMENT, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatRadioModule } from '@angular/material/radio';
import { MatSelectModule } from '@angular/material/select';
import { RouterLink } from '@angular/router';
import { SiPermisoDirective } from '@vitrina/shared/auth';
import { AccionesFormularioComponent, AvisosService, CargandoComponent, descargarArchivo, EstadoVacioComponent, PanelLateralComponent } from '@vitrina/shared/ui';
import type { EmpresaConEmisor } from '../../models/emisor';
import { aErrorFe } from '../../models/error-fe';
import { CODIGOS_ERROR_MONITOR } from '../../models/mensajes-monitor';
import { MENSAJES_REGISTRO_VENTAS, NOMBRES_MES, TEXTOS_FORMATO } from '../../models/mensajes-registro-ventas';
import { PERMISOS_FE_UI } from '../../models/permisos-fe';
import { FORMATOS_REGISTRO_VENTAS, type FormatoRegistroVentas, type SolicitudRegistroVentas } from '../../models/registro-ventas';
import { EmisoresCliente } from '../../services/emisores.cliente';
import { RegistroVentasCliente } from '../../services/registro-ventas.cliente';
import {
  aniosElegibles,
  armarPeriodo,
  aTextoPeriodo,
  esPeriodoPermitido,
  partesDePeriodo,
  periodoEnCurso,
  periodoPorDefecto,
  ultimoDiaDelPeriodo,
} from '../../utils/periodo-registro';

export interface DatosPanelRegistroVentas {
  /** El instante de apertura: fija el mes por defecto y los meses futuros. */
  hoy: Date;
  /** La lista de emisores, para el enlace del estado vacío. */
  urlEmisores: string;
}

/** El panel se cierra solo si el MFA venció: la página repite el paso por MFA con `?accion=registro-ventas`. */
export const CIERRE_POR_MFA = 'mfa-requerida';
export type ResultadoPanelRegistroVentas = typeof CIERRE_POR_MFA;

const ORDEN_FORMATOS: readonly FormatoRegistroVentas[] = [FORMATOS_REGISTRO_VENTAS.xlsx, FORMATOS_REGISTRO_VENTAS.sireTxt];

/** Contenido del panel lateral «Registro de ventas» (spec 119b; artboard FE-RegistroVentas). */
@Component({
  selector: 'vit-panel-registro-ventas',
  imports: [
    ReactiveFormsModule,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatRadioModule,
    MatSelectModule,
    RouterLink,
    SiPermisoDirective,
    AccionesFormularioComponent,
    CargandoComponent,
    EstadoVacioComponent,
    PanelLateralComponent,
  ],
  templateUrl: './panel-registro-ventas.component.html',
})
export class PanelRegistroVentasComponent {
  private readonly referencia = inject<MatDialogRef<PanelRegistroVentasComponent, ResultadoPanelRegistroVentas>>(MatDialogRef);
  private readonly datos = inject<DatosPanelRegistroVentas>(MAT_DIALOG_DATA);
  private readonly emisores = inject(EmisoresCliente);
  private readonly registroVentas = inject(RegistroVentasCliente);
  private readonly avisos = inject(AvisosService);
  private readonly documento = inject(DOCUMENT);

  protected readonly mensajes = MENSAJES_REGISTRO_VENTAS;
  protected readonly permisos = PERMISOS_FE_UI;
  protected readonly urlEmisores = this.datos.urlEmisores;
  protected readonly anios = aniosElegibles(this.datos.hoy);
  protected readonly formatos = ORDEN_FORMATOS.map((codigo) => ({ codigo, ...TEXTOS_FORMATO[codigo] }));

  private readonly periodoInicial = partesDePeriodo(periodoPorDefecto(this.datos.hoy));
  protected readonly formulario = inject(NonNullableFormBuilder).group({
    empresaId: ['', Validators.required],
    mes: [this.periodoInicial.mes],
    anio: [this.periodoInicial.anio],
    formato: [FORMATOS_REGISTRO_VENTAS.xlsx as FormatoRegistroVentas],
  });
  private readonly valores = toSignal(this.formulario.valueChanges, { initialValue: this.formulario.getRawValue() });

  /** null mientras carga. Solo las que tienen emisor configurado: el registro lleva el RUC del emisor. */
  protected readonly empresas = signal<EmpresaConEmisor[] | null>(null);
  protected readonly errorEmpresas = signal(false);
  protected readonly descargando = signal(false);
  /** Franja sobre el pie con el último error de la descarga; el panel no se cierra. */
  protected readonly error = signal<string | null>(null);

  protected readonly hayEmpresas = computed(() => (this.empresas()?.length ?? 0) > 0);
  protected readonly empresaUnica = computed(() => {
    const empresas = this.empresas();
    return empresas?.length === 1 ? empresas[0] : null;
  });
  private readonly empresaElegida = computed(() => this.empresas()?.find((empresa) => empresa.empresaId === this.valores().empresaId) ?? null);
  private readonly anioElegido = computed(() => this.valores().anio ?? this.periodoInicial.anio);
  private readonly periodo = computed(() => armarPeriodo({ anio: this.anioElegido(), mes: this.valores().mes ?? this.periodoInicial.mes }));
  protected readonly meses = computed(() =>
    NOMBRES_MES.map((nombre, indice) => {
      const numero = indice + 1;
      return { numero, nombre, futuro: !esPeriodoPermitido(armarPeriodo({ anio: this.anioElegido(), mes: numero }), this.datos.hoy) };
    }),
  );
  protected readonly ayudaPeriodo = computed(() => this.mensajes.ayudaPeriodo(ultimoDiaDelPeriodo(this.periodo()), aTextoPeriodo(this.periodo())));
  protected readonly formatoElegido = computed(() => this.valores().formato ?? FORMATOS_REGISTRO_VENTAS.xlsx);
  protected readonly resumen = computed(() => {
    const empresa = this.empresaElegida();
    if (!empresa) return '';
    const { anio, mes } = partesDePeriodo(this.periodo());
    return this.mensajes.resumen(empresa.razonSocial, NOMBRES_MES[mes - 1], anio, TEXTOS_FORMATO[this.formatoElegido()].corto);
  });
  protected readonly descargable = computed(() => this.empresaElegida() !== null && esPeriodoPermitido(this.periodo(), this.datos.hoy));

  constructor() {
    this.formulario.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => this.error.set(null));
    void this.cargarEmpresas();
  }

  protected opcionEmpresa(empresa: EmpresaConEmisor): string {
    return this.mensajes.opcionEmpresa(empresa.razonSocial, empresa.ruc);
  }

  /** Al pasar al año en curso, un mes futuro elegido baja al mes en curso. */
  protected elegirAnio(): void {
    if (esPeriodoPermitido(this.periodo(), this.datos.hoy)) return;
    this.formulario.controls.mes.setValue(partesDePeriodo(periodoEnCurso(this.datos.hoy)).mes);
  }

  /** También al seguir el enlace a emisores: `MatDialog` solo se cierra solo con la navegación del historial, no con `routerLink`. */
  protected cerrar(): void {
    this.referencia.close();
  }

  /** El panel queda abierto: se puede bajar el otro formato u otro mes sin reabrirlo. */
  protected async descargar(): Promise<void> {
    if (this.descargando() || !this.descargable()) return;
    const solicitud = this.solicitud();
    this.descargando.set(true);
    this.error.set(null);
    try {
      const { archivo, nombre } = await this.registroVentas.descargar(solicitud);
      descargarArchivo(this.documento, archivo, nombre);
      this.avisos.toast('exito', this.mensajes.descargado(aTextoPeriodo(solicitud.periodo), TEXTOS_FORMATO[solicitud.formato].corto));
    } catch (error) {
      this.mostrarError(error);
    } finally {
      this.descargando.set(false);
    }
  }

  private solicitud(): SolicitudRegistroVentas {
    return { empresaId: this.formulario.controls.empresaId.value, periodo: this.periodo(), formato: this.formatoElegido() };
  }

  private mostrarError(error: unknown): void {
    const errorFe = aErrorFe(error);
    if (errorFe.codigo === CODIGOS_ERROR_MONITOR.mfaRequerida) {
      this.referencia.close(CIERRE_POR_MFA);
      return;
    }
    this.error.set(errorFe.message);
  }

  private async cargarEmpresas(): Promise<void> {
    try {
      const conEmisor = (await this.emisores.listar()).filter((empresa) => empresa.emisor !== null);
      this.empresas.set(conEmisor);
      if (conEmisor.length > 0) this.formulario.controls.empresaId.setValue(conEmisor[0].empresaId);
    } catch {
      this.empresas.set([]);
      this.errorEmpresas.set(true);
    }
  }
}
