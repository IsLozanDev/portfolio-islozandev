import { Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  AccionesFilaDirective,
  CeldaTablaDirective,
  filasDePagina,
  FiltrosComponent,
  TablaComponent,
  type CambioPagina,
  type ColumnaTabla,
  type DefinicionFiltro,
  type TonoEstado,
  PanelLateralService,
  type ValorFiltros,
} from '@vitrina/shared/ui';
import { CONFIG_AUTH } from '@vitrina/shared/auth';
import { firstValueFrom, map } from 'rxjs';
import { PanelRegistrarIncidenteComponent } from '../../components/panel-registrar-incidente/panel-registrar-incidente.component';
import { ChipPlazoIncidenteComponent } from '../../components/chip-plazo-incidente/chip-plazo-incidente.component';
import { aErrorIncidente } from '../../models/error-incidente';
import {
  ESTADOS_INCIDENTE,
  ETIQUETAS_ESTADO_INCIDENTE,
  ETIQUETAS_ORIGEN_INCIDENTE,
  TONOS_ESTADO_INCIDENTE,
  type EstadoIncidente,
} from '../../models/estados-incidente';
import type { IncidenteListado } from '../../models/incidente';
import { COLUMNAS_INCIDENTES, MENSAJES_LISTA_INCIDENTES } from '../../models/mensajes-incidentes';
import { IncidentesCliente } from '../../services/incidentes.cliente';
import type { ResultadoPanelIncidente } from '../../utils/envio-de-panel';
import {
  estadoDeVista,
  filtroDesdeUrl,
  PARAMETRO_URL,
  parametrosUrlDe,
  valorFiltroDe,
  VISTA_ACTIVOS,
  vistaDesdeFiltro,
  type FiltroLista,
} from '../../utils/filtro-lista';
import { formatearFechaHora } from '../../utils/formato';
import { ordenarActivos } from '../../utils/ordenar-activos';

/** Lo que muestra cada celda, ya como texto; `estadoIncidente` y `venceEn` alimentan el chip de plazo. */
export interface FilaIncidente {
  id: string;
  codigo: string;
  estado: string;
  tonoEstado: TonoEstado;
  origen: string;
  fechaConocimiento: string;
  plazo: string;
  tenantsAfectados: number;
  creadoEn: string;
  estadoIncidente: EstadoIncidente;
  venceEn: Date | null;
}

const COLUMNAS: ColumnaTabla<FilaIncidente>[] = [
  { clave: 'codigo', titulo: COLUMNAS_INCIDENTES.codigo, movil: 'titulo', ordenable: false },
  { clave: 'estado', titulo: COLUMNAS_INCIDENTES.estado, movil: 'estado', tono: (fila) => fila.tonoEstado, ordenable: false },
  { clave: 'plazo', titulo: COLUMNAS_INCIDENTES.plazo, movil: 'detalle', ordenable: false },
  { clave: 'origen', titulo: COLUMNAS_INCIDENTES.origen, ordenable: false },
  { clave: 'fechaConocimiento', titulo: COLUMNAS_INCIDENTES.fechaConocimiento, ordenable: false },
  { clave: 'tenantsAfectados', titulo: COLUMNAS_INCIDENTES.tenantsAfectados, ordenable: false },
  { clave: 'creadoEn', titulo: COLUMNAS_INCIDENTES.creadoEn, ordenable: false },
];

const FILTROS: DefinicionFiltro[] = [
  {
    clave: PARAMETRO_URL.estado,
    etiqueta: MENSAJES_LISTA_INCIDENTES.filtroEstado,
    textoTodos: MENSAJES_LISTA_INCIDENTES.vistaTodos,
    opciones: [
      { valor: VISTA_ACTIVOS, etiqueta: MENSAJES_LISTA_INCIDENTES.vistaActivos },
      ...ESTADOS_INCIDENTE.map((estado) => ({ valor: estado, etiqueta: ETIQUETAS_ESTADO_INCIDENTE[estado] })),
    ],
  },
];

/**
 * Incidentes de seguridad de datos con el plazo de 48 h a la vista (spec 66). Por defecto, los activos ordenados por
 * vencimiento y paginados en el navegador; los demás filtros paginan en la API.
 */
@Component({
  selector: 'vit-incidentes-lista',
  imports: [MatButtonModule, MatIconModule, RouterLink, AccionesFilaDirective, CeldaTablaDirective, FiltrosComponent, TablaComponent, ChipPlazoIncidenteComponent],
  templateUrl: './incidentes-lista.page.html',
})
export class IncidentesListaPage {
  private readonly incidentes = inject(IncidentesCliente);
  private readonly router = inject(Router);
  private readonly ruta = inject(ActivatedRoute);
  private readonly panelLateral = inject(PanelLateralService);
  private readonly rutaProhibido = inject(CONFIG_AUTH).rutas.prohibido;

  protected readonly mensajes = MENSAJES_LISTA_INCIDENTES;
  protected readonly columnas = COLUMNAS;
  protected readonly filtros = FILTROS;

  protected readonly filtro = signal<FiltroLista>(filtroDesdeUrl(this.ruta.snapshot.queryParamMap));
  protected readonly valorInicialFiltros = { [PARAMETRO_URL.estado]: valorFiltroDe(this.filtro().vista) };
  private readonly cargadas = signal<{ filas: FilaIncidente[]; total: number }>({ filas: [], total: 0 });
  /** En la vista de activos llegan todas y se corta aquí la página; en las demás, la API ya trae una. */
  protected readonly filasVisibles = computed(() => {
    const { filas } = this.cargadas();
    const { vista, pagina, tamano } = this.filtro();
    return vista === VISTA_ACTIVOS ? filasDePagina(filas, { indice: pagina - 1, tamano }) : filas;
  });
  protected readonly total = computed(() => this.cargadas().total);
  protected readonly cargando = signal(false);
  protected readonly error = signal<string | null>(null);
  /** Solo se pinta la respuesta de la última consulta: un filtro rápido no la pisa con una vieja. */
  private consultaActual = 0;

  constructor() {
    this.ruta.queryParamMap.pipe(map(filtroDesdeUrl), takeUntilDestroyed()).subscribe((filtro) => {
      this.filtro.set(filtro);
      void this.cargar();
    });
  }

  protected filtrar(valor: ValorFiltros): void {
    this.navegar({ ...this.filtro(), vista: vistaDesdeFiltro(valor[PARAMETRO_URL.estado]), pagina: 1 });
  }

  protected paginar({ indice, tamano }: CambioPagina): void {
    this.navegar({ ...this.filtro(), pagina: indice + 1, tamano });
  }

  /** Registrado, se va a su detalle: ahí está el paso siguiente. */
  protected async registrar(): Promise<void> {
    const referencia = this.panelLateral.abrir<PanelRegistrarIncidenteComponent, undefined, ResultadoPanelIncidente>(PanelRegistrarIncidenteComponent, { datos: undefined });
    const resultado = await firstValueFrom(referencia.afterClosed());
    if (resultado?.tipo === 'guardado') await this.router.navigate([resultado.incidente.id], { relativeTo: this.ruta });
    if (resultado?.tipo === 'prohibido') await this.router.navigateByUrl(this.rutaProhibido);
  }

  private navegar(filtro: FiltroLista): void {
    void this.router.navigate([], { relativeTo: this.ruta, queryParams: parametrosUrlDe(filtro) });
  }

  private async cargar(): Promise<void> {
    const consulta = ++this.consultaActual;
    this.cargando.set(true);
    this.error.set(null);
    try {
      const cargadas = await this.consultar(this.filtro());
      if (consulta !== this.consultaActual) return;
      this.cargadas.set(cargadas);
    } catch (error) {
      if (consulta !== this.consultaActual) return;
      this.cargadas.set({ filas: [], total: 0 });
      this.error.set(aErrorIncidente(error).message);
    } finally {
      if (consulta === this.consultaActual) this.cargando.set(false);
    }
  }

  private async consultar({ vista, pagina, tamano }: FiltroLista): Promise<{ filas: FilaIncidente[]; total: number }> {
    if (vista === VISTA_ACTIVOS) {
      const activos = ordenarActivos(await this.incidentes.listarActivos());
      return { filas: activos.map(filaDe), total: activos.length };
    }
    const listado = await this.incidentes.listar({ estado: estadoDeVista(vista), pagina, tamano });
    return { filas: listado.items.map(filaDe), total: listado.total };
  }
}

function filaDe(incidente: IncidenteListado): FilaIncidente {
  return {
    id: incidente.id,
    codigo: incidente.codigo,
    estado: ETIQUETAS_ESTADO_INCIDENTE[incidente.estado],
    tonoEstado: TONOS_ESTADO_INCIDENTE[incidente.estado],
    origen: ETIQUETAS_ORIGEN_INCIDENTE[incidente.origen],
    fechaConocimiento: formatearFechaHora(incidente.fechaConocimiento),
    plazo: '',
    tenantsAfectados: incidente.tenantsAfectados,
    creadoEn: formatearFechaHora(incidente.creadoEn),
    estadoIncidente: incidente.estado,
    venceEn: incidente.venceEn,
  };
}
