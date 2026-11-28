import { BreakpointObserver, Breakpoints } from '@angular/cdk/layout';
import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import {
  AccionesFilaDirective,
  CeldaTablaDirective,
  EstadoVacioComponent,
  filasDePagina,
  FiltrosComponent,
  PanelLateralService,
  TablaComponent,
  TAMANO_PAGINA_POR_DEFECTO,
  type CambioPagina,
  type ColumnaTabla,
  type DefinicionFiltro,
  type OpcionFiltro,
  type TonoEstado,
  type ValorFiltros,
} from '@vitrina/shared/ui';
import { map } from 'rxjs';
import { SerieDetalleComponent, type DatosDetalleSerie, type ResultadoDetalleSerie } from '../../components/serie-detalle/serie-detalle.component';
import {
  SerieFormularioComponent,
  type DatosSerieFormulario,
  type ResultadoSerieFormulario,
} from '../../components/serie-formulario/serie-formulario.component';
import { aErrorAdmin } from '../../models/error-admin';
import {
  COLUMNAS_SERIES,
  ETIQUETAS_GRUPO_SERIE,
  ETIQUETAS_REINICIO_SERIE,
  ETIQUETAS_TIPO_SERIE,
  FILTROS_SERIES,
  MENSAJES_ALTA_SERIE,
  MENSAJES_ESTADO_SERIE,
  MENSAJES_SERIES,
} from '../../models/mensajes-series';
import { GRUPOS_SERIE, TIPOS_SERIE, type EstadoSerie, type Serie } from '../../models/serie';
import { tonoDeSerie } from '../../models/tonos-serie';
import type { Ubicacion } from '../../models/ubicacion';
import { CambioEstadoSerieService } from '../../services/cambio-estado-serie.service';
import { OrganizacionCliente } from '../../services/organizacion.cliente';
import { SeriesCliente } from '../../services/series.cliente';
import {
  cambiaConsultaDeApi,
  CLAVE_FILTRO_SERIE,
  corregirDependencias,
  ESTADOS_FILTRO_SERIE,
  FILTRO_SERIES_VACIO,
  filtrarEnCliente,
  filtroDeApi,
  filtroDesdeValor,
  hayFiltros,
  mismoFiltro,
  valorDeFiltro,
  type EstadoFiltroSerie,
  type FiltroListaSeries,
} from '../../utils/filtro-series';

/** Lo que muestra cada celda, ya como texto; `serie` va entera para las acciones. */
export interface FilaSerie {
  serie: Serie;
  codigo: string;
  tipo: string;
  empresa: string;
  /** «Sucursal · Unidad», lo que haya; vacío en una serie de empresa. */
  sucursalYUnidad: string;
  digitos: number;
  reinicio: string;
  ultimoNumero: number;
  siguiente: string;
  estado: string;
  tonoEstado: TonoEstado;
  /** Celular: «B002 · Boleta» en el título y el ámbito en una línea. */
  serieYTipo: string;
  ambitoEnLinea: string;
}

/** La API no pagina (decenas de series por tenant): se pagina en el navegador. */
const PRIMERA_PAGINA: CambioPagina = { indice: 0, tamano: TAMANO_PAGINA_POR_DEFECTO };

const COLUMNAS_ESCRITORIO: ColumnaTabla<FilaSerie>[] = [
  { clave: 'codigo', titulo: COLUMNAS_SERIES.serie },
  { clave: 'tipo', titulo: COLUMNAS_SERIES.tipo },
  { clave: 'empresa', titulo: COLUMNAS_SERIES.ambito },
  { clave: 'digitos', titulo: COLUMNAS_SERIES.digitos },
  { clave: 'reinicio', titulo: COLUMNAS_SERIES.reinicio },
  { clave: 'ultimoNumero', titulo: COLUMNAS_SERIES.ultimoNumero },
  { clave: 'siguiente', titulo: COLUMNAS_SERIES.siguiente },
  { clave: 'estado', titulo: COLUMNAS_SERIES.estado, tono: (fila) => fila.tonoEstado },
];

const COLUMNAS_MOVIL: ColumnaTabla<FilaSerie>[] = [
  { clave: 'serieYTipo', titulo: COLUMNAS_SERIES.serie, movil: 'titulo' },
  { clave: 'estado', titulo: COLUMNAS_SERIES.estado, movil: 'estado', tono: (fila) => fila.tonoEstado },
  { clave: 'ambitoEnLinea', titulo: COLUMNAS_SERIES.ambito, movil: 'detalle' },
];

const ETIQUETAS_ESTADO_FILTRO: Readonly<Record<EstadoFiltroSerie, string>> = { ACTIVA: MENSAJES_SERIES.activa, INACTIVA: MENSAJES_SERIES.inactiva };

/** Series de numeración del tenant con filtros (spec 60, UI de TR-RF-035). La ruta exige aal2. */
@Component({
  selector: 'vit-series-lista',
  imports: [MatButtonModule, MatIconModule, MatMenuModule, AccionesFilaDirective, CeldaTablaDirective, EstadoVacioComponent, FiltrosComponent, TablaComponent],
  templateUrl: './series-lista.page.html',
})
export class SeriesListaPage {
  private readonly series = inject(SeriesCliente);
  private readonly organizacion = inject(OrganizacionCliente);
  private readonly cambioEstado = inject(CambioEstadoSerieService);
  private readonly panel = inject(PanelLateralService);

  protected readonly mensajes = MENSAJES_SERIES;
  protected readonly mensajesEstado = MENSAJES_ESTADO_SERIE;
  protected readonly mensajesAlta = MENSAJES_ALTA_SERIE;
  /** En celular las acciones de la fila van en un menú. */
  protected readonly esMovil = toSignal(
    inject(BreakpointObserver)
      .observe(Breakpoints.XSmall)
      .pipe(map((estado) => estado.matches)),
    { initialValue: false },
  );
  protected readonly columnas = computed(() => (this.esMovil() ? COLUMNAS_MOVIL : COLUMNAS_ESCRITORIO));

  private readonly empresas = signal<Ubicacion[]>([]);
  private readonly sucursales = signal<Ubicacion[]>([]);
  private readonly seriesDeApi = signal<Serie[]>([]);
  protected readonly filtro = signal<FiltroListaSeries>(FILTRO_SERIES_VACIO);
  /** Cambia cuando la página corrige un filtro dependiente: `vit-filtros` se recrea con el valor corregido. */
  protected readonly versionFiltros = signal(0);
  protected readonly cargando = signal(true);
  protected readonly procesando = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly paginaActual = signal<CambioPagina>(PRIMERA_PAGINA);

  protected readonly definiciones = computed(() => this.definicionesDeFiltros());
  protected readonly valorInicialFiltros = computed(() => valorDeFiltro(this.filtro()));
  protected readonly filas = computed(() => filtrarEnCliente(this.seriesDeApi(), this.filtro()).map(filaDe));
  protected readonly filasVisibles = computed(() => filasDePagina(this.filas(), this.paginaActual()));
  protected readonly tenantSinSeries = computed(() => !this.cargando() && this.seriesDeApi().length === 0 && !hayFiltros(this.filtro()));

  /** Solo se pinta la respuesta de la última consulta: un filtro rápido no la pisa con una vieja. */
  private consultaActual = 0;

  constructor() {
    void this.cargarEmpresas();
    void this.cargar();
  }

  protected filtrar(valor: ValorFiltros): void {
    const anterior = this.filtro();
    const elegido = filtroDesdeValor(valor);
    const corregido = corregirDependencias(anterior, elegido);
    if (!mismoFiltro(corregido, elegido)) this.versionFiltros.update((version) => version + 1);
    this.filtro.set(corregido);
    this.paginaActual.set({ ...this.paginaActual(), indice: PRIMERA_PAGINA.indice });
    if (corregido.empresaId !== anterior.empresaId) void this.cargarSucursales(corregido.empresaId);
    if (cambiaConsultaDeApi(anterior, corregido)) void this.cargar();
  }

  protected paginar(cambio: CambioPagina): void {
    this.paginaActual.set(cambio);
  }

  protected nuevaSerie(): void {
    const datos: DatosSerieFormulario = { empresas: this.empresas(), empresaId: this.filtro().empresaId };
    this.panel
      .abrir<SerieFormularioComponent, DatosSerieFormulario, ResultadoSerieFormulario>(SerieFormularioComponent, { datos })
      .afterClosed()
      .subscribe((resultado) => {
        if (resultado === 'creada') void this.cargar();
      });
  }

  protected ver(fila: FilaSerie): void {
    const datos: DatosDetalleSerie = { serie: fila.serie, alCambiarEstado: (estado) => this.actualizarEstado(estado) };
    this.panel
      .abrir<SerieDetalleComponent, DatosDetalleSerie, ResultadoDetalleSerie>(SerieDetalleComponent, { datos })
      .afterClosed()
      .subscribe((resultado) => {
        if (resultado === 'no-existe') void this.cargar();
      });
  }

  protected async cambiarEstado(fila: FilaSerie): Promise<void> {
    if (this.procesando()) return;
    this.procesando.set(true);
    const resultado = await this.cambioEstado.cambiar(fila.serie, !fila.serie.activa);
    this.procesando.set(false);
    if (resultado.tipo === 'cambiado') this.actualizarEstado(resultado.estado);
    if (resultado.tipo === 'no-existe') void this.cargar();
  }

  private actualizarEstado({ id, activa }: EstadoSerie): void {
    this.seriesDeApi.update((series) => series.map((serie) => (serie.id === id ? { ...serie, activa } : serie)));
  }

  private async cargar(): Promise<void> {
    const consulta = ++this.consultaActual;
    this.cargando.set(true);
    this.error.set(null);
    try {
      const series = await this.series.listar(filtroDeApi(this.filtro()));
      if (consulta === this.consultaActual) this.seriesDeApi.set(series);
    } catch (error) {
      if (consulta !== this.consultaActual) return;
      this.seriesDeApi.set([]);
      this.error.set(aErrorAdmin(error).message);
    } finally {
      if (consulta === this.consultaActual) this.cargando.set(false);
    }
  }

  private async cargarEmpresas(): Promise<void> {
    try {
      this.empresas.set(await this.organizacion.empresas());
    } catch (error) {
      this.error.set(aErrorAdmin(error).message);
    }
  }

  private async cargarSucursales(empresaId: string | null): Promise<void> {
    this.sucursales.set([]);
    if (!empresaId) return;
    try {
      const sucursales = await this.organizacion.sucursales(empresaId);
      if (this.filtro().empresaId === empresaId) this.sucursales.set(sucursales);
    } catch (error) {
      this.error.set(aErrorAdmin(error).message);
    }
  }

  /** Sin empresa elegida no hay sucursales que ofrecer: el filtro de sucursal no aparece. */
  private definicionesDeFiltros(): DefinicionFiltro[] {
    const empresa = { clave: CLAVE_FILTRO_SERIE.empresa, etiqueta: FILTROS_SERIES.empresa, opciones: this.empresas().map(opcionDeUbicacion) };
    const sucursal = { clave: CLAVE_FILTRO_SERIE.sucursal, etiqueta: FILTROS_SERIES.sucursal, opciones: this.sucursales().map(opcionDeUbicacion) };
    const grupo = {
      clave: CLAVE_FILTRO_SERIE.grupo,
      etiqueta: FILTROS_SERIES.grupo,
      opciones: GRUPOS_SERIE.map((valor) => ({ valor, etiqueta: ETIQUETAS_GRUPO_SERIE[valor] })),
    };
    const tipo = { clave: CLAVE_FILTRO_SERIE.tipo, etiqueta: FILTROS_SERIES.tipo, opciones: TIPOS_SERIE.map((valor) => ({ valor, etiqueta: ETIQUETAS_TIPO_SERIE[valor] })) };
    const estado = {
      clave: CLAVE_FILTRO_SERIE.estado,
      etiqueta: FILTROS_SERIES.estado,
      opciones: ESTADOS_FILTRO_SERIE.map((valor) => ({ valor, etiqueta: ETIQUETAS_ESTADO_FILTRO[valor] })),
    };
    return this.filtro().empresaId ? [empresa, sucursal, grupo, tipo, estado] : [empresa, grupo, tipo, estado];
  }
}

function opcionDeUbicacion(ubicacion: Ubicacion): OpcionFiltro {
  return { valor: ubicacion.id, etiqueta: ubicacion.nombre };
}

function filaDe(serie: Serie): FilaSerie {
  const sucursalYUnidad = [serie.sucursalNombre, serie.unidadNombre].filter(Boolean).join(MENSAJES_SERIES.separadorAmbito);
  const tipo = ETIQUETAS_TIPO_SERIE[serie.tipo];
  return {
    serie,
    codigo: serie.serie,
    tipo,
    empresa: serie.empresaNombre,
    sucursalYUnidad,
    digitos: serie.digitos,
    reinicio: ETIQUETAS_REINICIO_SERIE[serie.reinicio],
    ultimoNumero: serie.ultimoNumero,
    siguiente: serie.siguienteFormateado,
    estado: serie.activa ? MENSAJES_SERIES.activa : MENSAJES_SERIES.inactiva,
    tonoEstado: tonoDeSerie(serie.activa),
    serieYTipo: [serie.serie, tipo].join(MENSAJES_SERIES.separadorAmbito),
    ambitoEnLinea: [serie.empresaNombre, sucursalYUnidad].filter(Boolean).join(MENSAJES_SERIES.separadorAmbito),
  };
}
