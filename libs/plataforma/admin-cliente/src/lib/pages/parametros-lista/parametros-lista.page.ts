import { BreakpointObserver, Breakpoints } from '@angular/cdk/layout';
import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatIconModule } from '@angular/material/icon';
import { SesionService } from '@vitrina/shared/auth';
import {
  AccionesFilaDirective,
  CeldaTablaDirective,
  ChipEstadoComponent,
  EstadoVacioComponent,
  filasDePagina,
  FiltrosComponent,
  PanelLateralService,
  TablaComponent,
  TAMANO_PAGINA_POR_DEFECTO,
  type CambioPagina,
  type ColumnaTabla,
  type DefinicionFiltro,
  type TonoEstado,
  type ValorFiltros,
} from '@vitrina/shared/ui';
import { map } from 'rxjs';
import { ParametroPanelComponent, type DatosParametroPanel, type ResultadoParametroPanel } from '../../components/parametro-panel/parametro-panel.component';
import { aErrorAdmin } from '../../models/error-admin';
import {
  COLUMNAS_PARAMETROS,
  ETIQUETAS_NIVEL_PARAMETRO,
  ETIQUETAS_ORIGEN_PARAMETRO,
  ETIQUETAS_TIPO_PARAMETRO,
  MENSAJES_PARAMETROS,
} from '../../models/mensajes-parametros';
import type { FiltroParametros, Parametro } from '../../models/parametro';
import { PERMISOS_PARAMETROS } from '../../models/permisos-parametros';
import { TONO_RETIRADO, TONO_SOLO_LECTURA, TONOS_ORIGEN_PARAMETRO } from '../../models/tonos-parametro';
import { ParametrosCliente } from '../../services/parametros.cliente';
import { valorLegible } from '../../utils/valor-parametro';

/** Lo que muestra cada celda, ya como texto; `parametro` va entero para el panel. */
export interface FilaParametro {
  parametro: Parametro;
  descripcion: string;
  codigo: string;
  tipo: string;
  seConfiguraHasta: string;
  efectivo: string;
  origen: string;
  tonoOrigen: TonoEstado;
  /** Con «Configurar»; si no, «Ver». */
  configurable: boolean;
}

const CLAVE_FILTRO_PRODUCTO = 'producto';
const PRODUCTO_PLATAFORMA = 'PLAT';

/** La API no pagina (decenas de parámetros por tenant): `vit-tabla` pagina en el navegador. */
const PRIMERA_PAGINA: CambioPagina = { indice: 0, tamano: TAMANO_PAGINA_POR_DEFECTO };

const COLUMNAS_MOVIL: ColumnaTabla<FilaParametro>[] = [
  { clave: 'descripcion', titulo: COLUMNAS_PARAMETROS.parametro, movil: 'titulo' },
  { clave: 'codigo', titulo: COLUMNAS_PARAMETROS.parametro, movil: 'detalle' },
  { clave: 'efectivo', titulo: COLUMNAS_PARAMETROS.efectivo, movil: 'detalle' },
];

/** Parámetros del tenant con su valor efectivo en la sucursal de la sesión (spec 61, UI de TR-RF-031 y TR-RF-033). */
@Component({
  selector: 'vit-parametros-lista',
  imports: [
    MatButtonModule,
    MatCheckboxModule,
    MatIconModule,
    AccionesFilaDirective,
    CeldaTablaDirective,
    ChipEstadoComponent,
    EstadoVacioComponent,
    FiltrosComponent,
    TablaComponent,
  ],
  templateUrl: './parametros-lista.page.html',
  styleUrl: './parametros-lista.page.css',
})
export class ParametrosListaPage {
  private readonly parametros = inject(ParametrosCliente);
  private readonly sesion = inject(SesionService);
  private readonly panel = inject(PanelLateralService);

  protected readonly mensajes = MENSAJES_PARAMETROS;
  protected readonly tonoRetirado = TONO_RETIRADO;
  protected readonly tonoSoloLectura = TONO_SOLO_LECTURA;
  private readonly puedeEditar = this.sesion.tiene(PERMISOS_PARAMETROS.editar);
  private readonly esMovil = toSignal(
    inject(BreakpointObserver)
      .observe(Breakpoints.XSmall)
      .pipe(map((estado) => estado.matches)),
    { initialValue: false },
  );

  private readonly parametrosDeApi = signal<Parametro[]>([]);
  /** Los productos vistos en cualquier consulta: filtrar por uno no quita los demás del selector. */
  private readonly productosVistos = signal<readonly string[]>([]);
  protected readonly filtro = signal<FiltroParametros>({});
  protected readonly cargando = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly paginaActual = signal<CambioPagina>(PRIMERA_PAGINA);

  private readonly tituloEfectivo = computed(() => {
    const contexto = this.sesion.contexto();
    const sucursal = (contexto?.sucursales ?? []).find((candidata) => candidata.id === contexto?.sucursalActual);
    return sucursal ? COLUMNAS_PARAMETROS.efectivoEn(sucursal.nombre) : COLUMNAS_PARAMETROS.efectivo;
  });
  protected readonly columnas = computed(() => (this.esMovil() ? COLUMNAS_MOVIL : this.columnasDeEscritorio()));
  protected readonly filtrosDeSeleccion = computed<DefinicionFiltro[]>(() => [
    { clave: CLAVE_FILTRO_PRODUCTO, etiqueta: MENSAJES_PARAMETROS.producto, opciones: this.productosVistos().map(opcionDeProducto) },
  ]);
  protected readonly filas = computed(() => this.parametrosDeApi().map((parametro) => this.filaDe(parametro)));
  protected readonly filasVisibles = computed(() => filasDePagina(this.filas(), this.paginaActual()));
  protected readonly tenantSinParametros = computed(() => !this.cargando() && !this.error() && this.filas().length === 0 && !hayFiltros(this.filtro()));

  /** Solo se pinta la respuesta de la última consulta: un filtro rápido no la pisa con una vieja. */
  private consultaActual = 0;

  constructor() {
    void this.cargar();
  }

  protected filtrar(valor: ValorFiltros): void {
    this.cambiarFiltro({ producto: valor[CLAVE_FILTRO_PRODUCTO] ?? undefined, q: valor.busqueda.trim() || undefined });
  }

  protected mostrarRetirados(mostrar: boolean): void {
    this.cambiarFiltro({ obsoletos: mostrar });
  }

  protected paginar(cambio: CambioPagina): void {
    this.paginaActual.set(cambio);
  }

  protected abrir(fila: FilaParametro): void {
    const datos: DatosParametroPanel = {
      parametro: fila.parametro,
      tituloEfectivo: this.tituloEfectivo(),
      alCambiar: () => this.recargarYBuscar(fila.codigo),
    };
    this.panel
      .abrir<ParametroPanelComponent, DatosParametroPanel, ResultadoParametroPanel>(ParametroPanelComponent, { datos })
      .afterClosed()
      .subscribe((resultado) => {
        if (resultado === 'no-existe') void this.cargar();
      });
  }

  private async recargarYBuscar(codigo: string): Promise<Parametro | undefined> {
    await this.cargar();
    return this.parametrosDeApi().find((parametro) => parametro.codigo === codigo);
  }

  private cambiarFiltro(cambios: FiltroParametros): void {
    this.filtro.update((actual) => ({ ...actual, ...cambios }));
    this.paginaActual.update((pagina) => ({ ...pagina, indice: PRIMERA_PAGINA.indice }));
    void this.cargar();
  }

  private async cargar(): Promise<void> {
    const consulta = ++this.consultaActual;
    this.cargando.set(true);
    this.error.set(null);
    try {
      const parametros = await this.parametros.listar(this.filtro());
      if (consulta !== this.consultaActual) return;
      this.parametrosDeApi.set(parametros);
      this.recordarProductos(parametros);
    } catch (error) {
      if (consulta !== this.consultaActual) return;
      this.parametrosDeApi.set([]);
      this.error.set(aErrorAdmin(error).message);
    } finally {
      if (consulta === this.consultaActual) this.cargando.set(false);
    }
  }

  private recordarProductos(parametros: readonly Parametro[]): void {
    const productos = new Set([...this.productosVistos(), ...parametros.map((parametro) => parametro.productoCodigo)]);
    this.productosVistos.set([...productos].sort());
  }

  private columnasDeEscritorio(): ColumnaTabla<FilaParametro>[] {
    return [
      { clave: 'descripcion', titulo: COLUMNAS_PARAMETROS.parametro },
      { clave: 'tipo', titulo: COLUMNAS_PARAMETROS.tipo },
      { clave: 'seConfiguraHasta', titulo: COLUMNAS_PARAMETROS.seConfiguraHasta },
      { clave: 'efectivo', titulo: this.tituloEfectivo() },
    ];
  }

  private filaDe(parametro: Parametro): FilaParametro {
    return {
      parametro,
      descripcion: parametro.descripcion,
      codigo: parametro.codigo,
      tipo: ETIQUETAS_TIPO_PARAMETRO[parametro.tipo],
      seConfiguraHasta: ETIQUETAS_NIVEL_PARAMETRO[parametro.alcanceMaximo],
      efectivo: valorLegible(parametro.tipo, parametro.efectivo.valor),
      origen: ETIQUETAS_ORIGEN_PARAMETRO[parametro.efectivo.origen],
      tonoOrigen: TONOS_ORIGEN_PARAMETRO[parametro.efectivo.origen],
      configurable: this.puedeEditar && parametro.editable && !parametro.obsoleto,
    };
  }
}

function opcionDeProducto(producto: string): { valor: string; etiqueta: string } {
  return { valor: producto, etiqueta: producto === PRODUCTO_PLATAFORMA ? MENSAJES_PARAMETROS.productoPlataforma : producto };
}

function hayFiltros(filtro: FiltroParametros): boolean {
  return Boolean(filtro.producto || filtro.q || filtro.obsoletos);
}
