import { BreakpointObserver, Breakpoints } from '@angular/cdk/layout';
import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatMenuModule } from '@angular/material/menu';
import { MatSelectModule } from '@angular/material/select';
import {
  AccionesFilaDirective,
  CeldaTablaDirective,
  EstadoVacioComponent,
  filasDePagina,
  PanelLateralService,
  TablaComponent,
  TAMANO_PAGINA_POR_DEFECTO,
  type CambioPagina,
  type ColumnaTabla,
  type TonoEstado,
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
  aplicarCambio,
  cambiaConsultaDeApi,
  ESTADOS_FILTRO_SERIE,
  FILTRO_SERIES_VACIO,
  filtrarEnCliente,
  filtroDeApi,
  hayFiltrosAdemasDeEmpresa,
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
  imports: [
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatMenuModule,
    MatSelectModule,
    AccionesFilaDirective,
    CeldaTablaDirective,
    EstadoVacioComponent,
    TablaComponent,
  ],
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
  protected readonly etiquetasFiltro = FILTROS_SERIES;
  protected readonly grupos = GRUPOS_SERIE;
  protected readonly etiquetasGrupo = ETIQUETAS_GRUPO_SERIE;
  protected readonly tipos = TIPOS_SERIE;
  protected readonly etiquetasTipo = ETIQUETAS_TIPO_SERIE;
  protected readonly estados = ESTADOS_FILTRO_SERIE;
  protected readonly etiquetasEstado = ETIQUETAS_ESTADO_FILTRO;
  /** En celular las acciones de la fila van en un menú. */
  protected readonly esMovil = toSignal(
    inject(BreakpointObserver)
      .observe(Breakpoints.XSmall)
      .pipe(map((estado) => estado.matches)),
    { initialValue: false },
  );
  protected readonly columnas = computed(() => (this.esMovil() ? COLUMNAS_MOVIL : COLUMNAS_ESCRITORIO));

  protected readonly empresas = signal<Ubicacion[]>([]);
  protected readonly sucursales = signal<Ubicacion[]>([]);
  private readonly seriesDeApi = signal<Serie[]>([]);
  protected readonly filtro = signal<FiltroListaSeries>(FILTRO_SERIES_VACIO);
  protected readonly cargando = signal(true);
  protected readonly procesando = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly paginaActual = signal<CambioPagina>(PRIMERA_PAGINA);

  protected readonly filas = computed(() => filtrarEnCliente(this.seriesDeApi(), this.filtro()).map(filaDe));
  protected readonly filasVisibles = computed(() => filasDePagina(this.filas(), this.paginaActual()));
  protected readonly tenantSinSeries = computed(() => !this.cargando() && this.seriesDeApi().length === 0 && !hayFiltrosAdemasDeEmpresa(this.filtro()));

  /** Solo se pinta la respuesta de la última consulta: un filtro rápido no la pisa con una vieja. */
  private consultaActual = 0;

  constructor() {
    void this.iniciar();
  }

  protected actualizarFiltro(cambios: Partial<FiltroListaSeries>): void {
    const anterior = this.filtro();
    const nuevo = aplicarCambio(anterior, cambios);
    this.filtro.set(nuevo);
    this.paginaActual.set({ ...this.paginaActual(), indice: PRIMERA_PAGINA.indice });
    if (nuevo.empresaId !== anterior.empresaId) void this.cargarSucursales(nuevo.empresaId);
    if (cambiaConsultaDeApi(anterior, nuevo)) void this.cargar();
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

  /** Como en el canvas, la lista abre con la primera empresa elegida; «Todas» sigue disponible. */
  private async iniciar(): Promise<void> {
    await this.cargarEmpresas();
    const [primera] = this.empresas();
    if (primera) {
      this.filtro.set({ ...this.filtro(), empresaId: primera.id });
      void this.cargarSucursales(primera.id);
    }
    await this.cargar();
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
