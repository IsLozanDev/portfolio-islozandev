import { BreakpointObserver, Breakpoints } from '@angular/cdk/layout';
import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatSelectModule } from '@angular/material/select';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { SesionService } from '@vitrina/shared/auth';
import {
  AccionesFilaDirective,
  AvisosService,
  CeldaTablaDirective,
  ChipEstadoComponent,
  EstadoVacioComponent,
  FiltrosComponent,
  filasDePagina,
  PanelLateralService,
  TablaComponent,
  TAMANO_PAGINA_POR_DEFECTO,
  type CambioPagina,
  type ColumnaTabla,
  type DefinicionFiltro,
  type TonoEstado,
  type ValorFiltros,
} from '@vitrina/shared/ui';
import { firstValueFrom, map } from 'rxjs';
import { PanelCrearPaginaComponent, type DatosPanelCrearPagina } from '../../components/panel-crear-pagina/panel-crear-pagina.component';
import { aErrorCms } from '../../models/error-cms';
import {
  ESTADOS_PAGINA,
  ETIQUETA_CAMBIOS_SIN_PUBLICAR,
  ETIQUETA_PORTADA,
  ETIQUETAS_ESTADO_PAGINA,
  TONO_CAMBIOS_SIN_PUBLICAR,
  TONOS_ESTADO_PAGINA,
  type EstadoPagina,
} from '../../models/estado-pagina';
import { MENSAJES_CONFIRMAR_PAGINA, MENSAJES_PAGINAS_LISTA, textoSinPaginas, textoTotalPaginas } from '../../models/mensajes-pagina';
import type { PaginaDetalle, PaginaResumen, SitioDePaginas } from '../../models/pagina';
import { PERMISOS_CMS_UI } from '../../models/permisos-cms';
import { CONSULTA_SITIO } from '../../models/rutas-pagina';
import { PaginasCliente } from '../../services/paginas.cliente';
import { accionesDe, tieneCambiosSinPublicar, type AccionesPagina } from '../../utils/acciones-pagina';
import { mensajeErrorPagina } from '../../utils/error-pagina';
import { formatoFechaCorta } from '../../utils/fechas';
import { FILTRO_PAGINAS_VACIO, filtrarPaginas, type FiltroPaginas } from '../../utils/filtro-paginas';

/** Lo que muestra cada celda, ya como texto; `pagina` va entera para las acciones. */
export interface FilaPagina {
  pagina: PaginaResumen;
  titulo: string;
  slug: string;
  estado: string;
  tonoEstado: TonoEstado;
  cambiosSinPublicar: boolean;
  publicadaEn: string;
  actualizadoEn: string;
  acciones: AccionesPagina;
  conAcciones: boolean;
}

const RUTA_SITIO = '/admin/sitio';
const CLAVE_FILTRO_ESTADO = 'estado';
const PRIMERA_PAGINA: CambioPagina = { indice: 0, tamano: TAMANO_PAGINA_POR_DEFECTO };
const PREFIJO_SLUG = '/';

const COLUMNAS: ColumnaTabla<FilaPagina>[] = [
  { clave: 'titulo', titulo: MENSAJES_PAGINAS_LISTA.columnaTitulo, movil: 'titulo' },
  { clave: 'slug', titulo: MENSAJES_PAGINAS_LISTA.columnaSlug, movil: 'detalle' },
  { clave: 'estado', titulo: MENSAJES_PAGINAS_LISTA.columnaEstado, movil: 'estado' },
  { clave: 'publicadaEn', titulo: MENSAJES_PAGINAS_LISTA.columnaPublicada, valorOrden: (fila) => fila.pagina.publicadaEn ?? '' },
  { clave: 'actualizadoEn', titulo: MENSAJES_PAGINAS_LISTA.columnaActualizada, valorOrden: (fila) => fila.pagina.actualizadoEn },
];

const FILTROS: DefinicionFiltro[] = [
  {
    clave: CLAVE_FILTRO_ESTADO,
    etiqueta: MENSAJES_PAGINAS_LISTA.estado,
    opciones: ESTADOS_PAGINA.map((estado) => ({ valor: estado, etiqueta: ETIQUETAS_ESTADO_PAGINA[estado] })),
  },
];

/** Páginas de un sitio (spec 84b, UI de TR-RF-120). Con varios sitios, el elegido queda en `?sitio=`. */
@Component({
  selector: 'vit-paginas-lista',
  imports: [
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatMenuModule,
    MatSelectModule,
    RouterLink,
    AccionesFilaDirective,
    CeldaTablaDirective,
    ChipEstadoComponent,
    EstadoVacioComponent,
    FiltrosComponent,
    TablaComponent,
  ],
  templateUrl: './paginas-lista.page.html',
})
export class PaginasListaPage {
  private readonly paginasCliente = inject(PaginasCliente);
  private readonly panel = inject(PanelLateralService);
  private readonly avisos = inject(AvisosService);
  private readonly router = inject(Router);
  private readonly ruta = inject(ActivatedRoute);
  private readonly sesion = inject(SesionService);

  protected readonly mensajes = MENSAJES_PAGINAS_LISTA;
  protected readonly columnas = COLUMNAS;
  protected readonly filtros = FILTROS;
  protected readonly etiquetaPortada = ETIQUETA_PORTADA;
  protected readonly etiquetaCambios = ETIQUETA_CAMBIOS_SIN_PUBLICAR;
  protected readonly tonoCambios = TONO_CAMBIOS_SIN_PUBLICAR;
  protected readonly rutaSitio = RUTA_SITIO;
  protected readonly editable = this.sesion.tiene(PERMISOS_CMS_UI.editarPaginas);
  protected readonly puedeIrASitio = this.sesion.tiene(PERMISOS_CMS_UI.consultar);
  protected readonly esMovil = toSignal(
    inject(BreakpointObserver)
      .observe(Breakpoints.XSmall)
      .pipe(map((estado) => estado.matches)),
    { initialValue: false },
  );

  protected readonly sitios = signal<readonly SitioDePaginas[]>([]);
  private readonly sitioPedido = toSignal(this.ruta.queryParamMap.pipe(map((parametros) => parametros.get(CONSULTA_SITIO))), { initialValue: null });
  protected readonly sitio = computed(() => this.sitios().find((sitio) => sitio.id === this.sitioPedido()) ?? this.sitios()[0] ?? null);
  private readonly paginas = signal<readonly PaginaResumen[]>([]);
  private readonly filtro = signal<FiltroPaginas>(FILTRO_PAGINAS_VACIO);
  protected readonly paginaActual = signal<CambioPagina>(PRIMERA_PAGINA);
  protected readonly cargando = signal(true);
  protected readonly procesando = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly filas = computed(() => filtrarPaginas(this.paginas(), this.filtro()).map((pagina) => filaDe(pagina, this.editable)));
  protected readonly filasVisibles = computed(() => filasDePagina(this.filas(), this.paginaActual()));
  /** El editor la lee para la marca y el host del sitio, que el detalle de la página no trae. */
  protected readonly consultaSitio = computed(() => ({ [CONSULTA_SITIO]: this.sitio()?.id }));
  protected readonly sinSitios = computed(() => !this.cargando() && !this.error() && this.sitios().length === 0);
  protected readonly sinPaginas = computed(() => !this.cargando() && this.sitio() !== null && this.paginas().length === 0);
  protected readonly textoSinPaginas = computed(() => textoSinPaginas(this.sitio()?.host ?? ''));
  protected readonly textoTotal = computed(() => textoTotalPaginas(this.paginas().length));

  constructor() {
    void this.iniciar();
  }

  protected async elegirSitio(sitioId: string): Promise<void> {
    await this.router.navigate([], { relativeTo: this.ruta, queryParams: { [CONSULTA_SITIO]: sitioId } });
    await this.cargarPaginas();
  }

  protected filtrar(valor: ValorFiltros): void {
    this.filtro.set({ texto: valor.busqueda, estado: (valor[CLAVE_FILTRO_ESTADO] as EstadoPagina | null) ?? null });
    this.paginaActual.update((actual) => ({ ...actual, indice: PRIMERA_PAGINA.indice }));
  }

  protected paginar(cambio: CambioPagina): void {
    this.paginaActual.set(cambio);
  }

  protected async abrirCrear(): Promise<void> {
    const sitio = this.sitio();
    if (!sitio) return;
    const referencia = this.panel.abrir<PanelCrearPaginaComponent, DatosPanelCrearPagina, PaginaDetalle>(PanelCrearPaginaComponent, {
      datos: { sitioId: sitio.id, host: sitio.host },
    });
    const pagina = await firstValueFrom(referencia.afterClosed());
    if (pagina) await this.router.navigate([pagina.id], { relativeTo: this.ruta, queryParams: this.consultaSitio() });
  }

  protected async publicar(fila: FilaPagina): Promise<void> {
    const confirmado = await this.avisos.confirmar({
      titulo: MENSAJES_CONFIRMAR_PAGINA.publicarTitulo(fila.titulo),
      texto: MENSAJES_CONFIRMAR_PAGINA.publicarTexto,
      textoConfirmar: MENSAJES_PAGINAS_LISTA.publicar,
    });
    if (confirmado) await this.ejecutar(() => this.paginasCliente.publicar(fila.pagina.id, fila.pagina.version), MENSAJES_PAGINAS_LISTA.publicada);
  }

  protected async despublicar(fila: FilaPagina): Promise<void> {
    const { confirmado } = await this.avisos.confirmarDestructiva({
      titulo: MENSAJES_CONFIRMAR_PAGINA.despublicarTitulo(fila.titulo),
      texto: MENSAJES_CONFIRMAR_PAGINA.despublicarTexto,
      textoConfirmar: MENSAJES_PAGINAS_LISTA.despublicar,
    });
    if (confirmado) await this.ejecutar(() => this.paginasCliente.despublicar(fila.pagina.id, fila.pagina.version), MENSAJES_PAGINAS_LISTA.despublicada);
  }

  protected async marcarPortada(fila: FilaPagina): Promise<void> {
    await this.ejecutar(() => this.paginasCliente.marcarPortada(fila.pagina.id, fila.pagina.version), MENSAJES_PAGINAS_LISTA.portadaMarcada);
  }

  protected async eliminar(fila: FilaPagina): Promise<void> {
    const { confirmado } = await this.avisos.confirmarDestructiva({
      titulo: MENSAJES_CONFIRMAR_PAGINA.eliminarTitulo(fila.titulo),
      texto: MENSAJES_CONFIRMAR_PAGINA.eliminarTexto,
      textoConfirmar: MENSAJES_PAGINAS_LISTA.eliminar,
    });
    if (confirmado) await this.ejecutar(() => this.paginasCliente.eliminar(fila.pagina.id), MENSAJES_PAGINAS_LISTA.eliminada);
  }

  /** Marcar la portada cambia también la anterior: tras cada acción se vuelve a pedir la lista. */
  private async ejecutar(accion: () => Promise<unknown>, textoExito: string): Promise<void> {
    if (this.procesando()) return;
    this.procesando.set(true);
    try {
      await accion();
      this.avisos.toast('exito', textoExito);
    } catch (error) {
      this.avisos.toast('error', mensajeErrorPagina(aErrorCms(error)));
    } finally {
      this.procesando.set(false);
    }
    await this.cargarPaginas();
  }

  private async iniciar(): Promise<void> {
    try {
      this.sitios.set(await this.paginasCliente.listarSitios());
    } catch (error) {
      this.error.set(aErrorCms(error).message);
      this.cargando.set(false);
      return;
    }
    await this.cargarPaginas();
  }

  private async cargarPaginas(): Promise<void> {
    const sitio = this.sitio();
    this.paginaActual.set(PRIMERA_PAGINA);
    if (!sitio) {
      this.cargando.set(false);
      return;
    }
    this.cargando.set(true);
    this.error.set(null);
    try {
      const paginas = await this.paginasCliente.listar(sitio.id);
      if (this.sitio()?.id === sitio.id) this.paginas.set(paginas);
    } catch (error) {
      this.paginas.set([]);
      this.error.set(aErrorCms(error).message);
    } finally {
      this.cargando.set(false);
    }
  }
}

function filaDe(pagina: PaginaResumen, editable: boolean): FilaPagina {
  const acciones = accionesDe(pagina);
  return {
    pagina,
    titulo: pagina.titulo,
    slug: PREFIJO_SLUG + pagina.slug,
    estado: ETIQUETAS_ESTADO_PAGINA[pagina.estado],
    tonoEstado: TONOS_ESTADO_PAGINA[pagina.estado],
    cambiosSinPublicar: tieneCambiosSinPublicar(pagina),
    publicadaEn: pagina.publicadaEn ? formatoFechaCorta(pagina.publicadaEn) : MENSAJES_PAGINAS_LISTA.sinPublicar,
    actualizadoEn: formatoFechaCorta(pagina.actualizadoEn),
    acciones,
    conAcciones: editable && (acciones.publicar || acciones.despublicar || acciones.marcarPortada || acciones.eliminar),
  };
}
