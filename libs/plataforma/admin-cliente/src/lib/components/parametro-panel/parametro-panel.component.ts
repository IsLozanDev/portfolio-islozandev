import { Component, computed, inject, signal, viewChild } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { SesionService } from '@vitrina/shared/auth';
import { AvisosService, CargandoComponent, ChipEstadoComponent, PanelLateralComponent } from '@vitrina/shared/ui';
import { aErrorAdmin } from '../../models/error-admin';
import { ParametroFormularioComponent } from '../parametro-formulario/parametro-formulario.component';
import {
  ETIQUETAS_NIVEL_PARAMETRO,
  ETIQUETAS_ORIGEN_PARAMETRO,
  ETIQUETAS_TIPO_PARAMETRO,
  MENSAJES_FORMULARIO_PARAMETRO,
  MENSAJES_PANEL_PARAMETRO,
  MENSAJES_PARAMETROS,
  MENSAJES_RESTABLECER_PARAMETRO,
} from '../../models/mensajes-parametros';
import { ALCANCES_EN_ORDEN, type DefinicionParametro, type DetalleParametro, type NivelParametro, type Parametro } from '../../models/parametro';
import { PERMISOS_PARAMETROS } from '../../models/permisos-parametros';
import { TONO_RETIRADO, TONO_SIN_EFECTO, TONO_SOLO_LECTURA, TONOS_ORIGEN_PARAMETRO } from '../../models/tonos-parametro';
import { ParametrosCliente } from '../../services/parametros.cliente';
import { nombreDeEntidad, RestablecerParametroService } from '../../services/restablecer-parametro.service';
import { formatearFechaHora } from '../../utils/formato';
import { restriccionesLegibles, valorLegible } from '../../utils/valor-parametro';

const ESTADO_NO_ENCONTRADO = 404;
const SANGRIA_JSON = 2;

export interface DatosParametroPanel {
  /** La fila de la lista: trae el efectivo en la sucursal de la sesión, que el detalle de la API no repite. */
  parametro: Parametro;
  /** «Efectivo en <sucursal>», el mismo encabezado de la lista. */
  tituloEfectivo: string;
  /** Recarga la lista y devuelve la fila nueva del parámetro, o `undefined` si dejó de salir. */
  alCambiar: () => Promise<Parametro | undefined>;
}

/** `no-existe`: el parámetro dejó de existir; el aviso ya se mostró y la lista recarga. */
export type ResultadoParametroPanel = 'no-existe';

/** Lo que muestra cada valor configurado, ya como texto; `nivel` va entero para restablecer. */
export interface FilaNivelParametro {
  nivel: NivelParametro;
  alcance: string;
  entidad: string;
  valor: string;
  modificado: string;
  /** Solo en un nivel sin efecto: por qué ya no cuenta. */
  notaSinEfecto: string | null;
}

/** Panel de un parámetro: efectivo, definición, valores por nivel con restablecer y el formulario «Fijar un valor» (spec 61). */
@Component({
  selector: 'vit-parametro-panel',
  imports: [MatButtonModule, MatIconModule, CargandoComponent, ChipEstadoComponent, PanelLateralComponent, ParametroFormularioComponent],
  templateUrl: './parametro-panel.component.html',
})
export class ParametroPanelComponent {
  private readonly referencia = inject<MatDialogRef<ParametroPanelComponent, ResultadoParametroPanel>>(MatDialogRef);
  private readonly datos = inject<DatosParametroPanel>(MAT_DIALOG_DATA);
  private readonly parametros = inject(ParametrosCliente);
  private readonly restablecimiento = inject(RestablecerParametroService);
  private readonly avisos = inject(AvisosService);

  protected readonly mensajes = MENSAJES_PANEL_PARAMETRO;
  protected readonly mensajesLista = MENSAJES_PARAMETROS;
  protected readonly mensajesRestablecer = MENSAJES_RESTABLECER_PARAMETRO;
  protected readonly mensajesFormulario = MENSAJES_FORMULARIO_PARAMETRO;
  protected readonly tituloEfectivo = this.datos.tituloEfectivo;
  protected readonly tonoSinEfecto = TONO_SIN_EFECTO;
  protected readonly tonoSoloLectura = TONO_SOLO_LECTURA;
  protected readonly tonoRetirado = TONO_RETIRADO;
  protected readonly puedeEditar = inject(SesionService).tiene(PERMISOS_PARAMETROS.editar);
  private readonly formulario = viewChild(ParametroFormularioComponent);

  protected readonly parametro = signal(this.datos.parametro);
  protected readonly detalle = signal<DetalleParametro | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly procesando = signal(false);

  /** La definición recién consultada manda sobre la de la fila: pudo retirarse o dejar de ser editable. */
  protected readonly definicion = computed<DefinicionParametro>(() => this.detalle()?.definicion ?? this.parametro());
  protected readonly efectivo = computed(() => valorLegible(this.definicion().tipo, this.parametro().efectivo.valor));
  protected readonly origen = computed(() => ETIQUETAS_ORIGEN_PARAMETRO[this.parametro().efectivo.origen]);
  protected readonly tonoOrigen = computed(() => TONOS_ORIGEN_PARAMETRO[this.parametro().efectivo.origen]);
  protected readonly tipo = computed(() => ETIQUETAS_TIPO_PARAMETRO[this.definicion().tipo]);
  protected readonly seConfiguraHasta = computed(() => ETIQUETAS_NIVEL_PARAMETRO[this.definicion().alcanceMaximo]);
  protected readonly restricciones = computed(() => restriccionesLegibles(this.definicion().tipo, this.definicion().esquema));
  /** Un defecto JSON no cabe en una línea: va formateado en un bloque. */
  protected readonly defectoEnBloque = computed(() =>
    this.definicion().tipo === 'JSON' ? JSON.stringify(this.definicion().valorDefecto, null, SANGRIA_JSON) : null,
  );
  protected readonly defecto = computed(() =>
    this.defectoEnBloque() ? MENSAJES_PANEL_PARAMETRO.defectoEnBloque : valorLegible(this.definicion().tipo, this.definicion().valorDefecto),
  );
  protected readonly nivelesDeApi = computed(() => this.detalle()?.niveles ?? []);
  protected readonly niveles = computed(() => nivelesEnOrden(this.nivelesDeApi()).map((nivel) => filaDeNivel(this.definicion(), nivel)));
  /** Un no editable sin valores viejos no tiene nada que mostrar ni que limpiar. */
  protected readonly conNiveles = computed(() => this.definicion().editable || this.niveles().length > 0);

  /** Fijar un no editable o un retirado responde 409: no se ofrece el formulario. */
  protected readonly conFormulario = computed(() => this.puedeEditar && this.detalle() !== null && this.definicion().editable && !this.definicion().obsoleto);
  /** El valor que el formulario tiene cargado; su fila se resalta. */
  protected readonly nivelEnEdicion = signal<NivelParametro | null>(null);

  constructor() {
    void this.cargar();
  }

  protected cerrar(): void {
    this.referencia.close();
  }

  protected enEdicion(fila: FilaNivelParametro): boolean {
    return this.conFormulario() && fila.nivel === this.nivelEnEdicion();
  }

  protected editar(fila: FilaNivelParametro): void {
    this.formulario()?.editar(fila.nivel);
  }

  protected async restablecer(fila: FilaNivelParametro): Promise<void> {
    if (this.procesando()) return;
    this.procesando.set(true);
    const resultado = await this.restablecimiento.restablecer(this.definicion(), fila.nivel);
    if (resultado !== 'sin-cambios') await this.recargar();
    this.procesando.set(false);
  }

  /** El efectivo pudo cambiar: se pide otra vez el detalle y la lista devuelve la fila nueva. */
  protected async recargar(): Promise<void> {
    const [, parametro] = await Promise.all([this.cargar(), this.datos.alCambiar()]);
    if (parametro) this.parametro.set(parametro);
  }

  private async cargar(): Promise<void> {
    try {
      this.detalle.set(await this.parametros.consultar(this.datos.parametro.codigo));
      this.error.set(null);
    } catch (error) {
      const errorAdmin = aErrorAdmin(error);
      if (errorAdmin.estado === ESTADO_NO_ENCONTRADO) {
        this.avisos.toast('error', MENSAJES_PANEL_PARAMETRO.noExiste);
        this.referencia.close('no-existe');
        return;
      }
      this.error.set(errorAdmin.message);
    }
  }
}

function nivelesEnOrden(niveles: readonly NivelParametro[]): NivelParametro[] {
  return [...niveles].sort((uno, otro) => ALCANCES_EN_ORDEN.indexOf(uno.alcance) - ALCANCES_EN_ORDEN.indexOf(otro.alcance));
}

function filaDeNivel(definicion: DefinicionParametro, nivel: NivelParametro): FilaNivelParametro {
  return {
    nivel,
    alcance: ETIQUETAS_NIVEL_PARAMETRO[nivel.alcance],
    entidad: nombreDeEntidad(nivel),
    valor: valorLegible(definicion.tipo, nivel.valor),
    modificado: MENSAJES_PANEL_PARAMETRO.modificadoEl(formatearFechaHora(new Date(nivel.modificadoEn))),
    notaSinEfecto: nivel.fueraDeAlcance ? notaSinEfecto(definicion) : null,
  };
}

function notaSinEfecto(definicion: DefinicionParametro): string {
  if (!definicion.editable) return MENSAJES_PANEL_PARAMETRO.loFijaLaPlataforma;
  return MENSAJES_PANEL_PARAMETRO.yaNoAplica(ETIQUETAS_NIVEL_PARAMETRO[definicion.alcanceMaximo]);
}
