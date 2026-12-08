import { Component, DOCUMENT, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatChipsModule } from '@angular/material/chips';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { ActivatedRoute, Router, RouterLink, type ParamMap } from '@angular/router';
import { SesionService, SiPermisoDirective } from '@vitrina/shared/auth';
import {
  AccionesFilaDirective,
  AvisosService,
  CargandoComponent,
  CeldaTablaDirective,
  ChipEstadoComponent,
  descargarArchivo,
  FiltrosComponent,
  PanelLateralService,
  provideFechaPeru,
  TablaComponent,
  type CambioPagina,
  type ColumnaTabla,
  type DefinicionFiltro,
  type TonoEstado,
  type ValorFiltros,
} from '@vitrina/shared/ui';
import {
  CIERRE_POR_MFA,
  PanelRegistroVentasComponent,
  type DatosPanelRegistroVentas,
  type ResultadoPanelRegistroVentas,
} from '../../components/panel-registro-ventas/panel-registro-ventas.component';
import { TotalesEstadoComponent } from '../../components/totales-estado/totales-estado.component';
import type { FilaMonitor, TotalesPorEstado } from '../../models/comprobante-monitor';
import { aErrorFe, type ErrorFe } from '../../models/error-fe';
import {
  ETIQUETAS_ESTADO_COMPROBANTE,
  ETIQUETAS_TIPO_COMPROBANTE,
  TIPOS_COMPROBANTE,
  TONOS_ESTADO_COMPROBANTE,
  type EstadoComprobante,
  type TipoComprobante,
} from '../../models/estado-comprobante';
import {
  ESTADO_RETORNO_MONITOR,
  PARAMETRO_URL_MONITOR,
  PRIMERA_PAGINA_MONITOR,
  TAMANO_PAGINA_MONITOR,
  type FiltroMonitor,
  type FiltroMonitorSinPagina,
} from '../../models/filtro-monitor';
import { CODIGOS_ERROR_MONITOR, MENSAJES_ACCIONES_MONITOR, MENSAJES_MONITOR } from '../../models/mensajes-monitor';
import { MENSAJES_REGISTRO_VENTAS } from '../../models/mensajes-registro-ventas';
import { PERMISOS_FE_UI } from '../../models/permisos-fe';
import { MonitorCliente } from '../../services/monitor.cliente';
import { PasoMfaService } from '../../services/paso-mfa.service';
import { documentoDelAdquirente } from '../../utils/documento-adquirente';
import { diaDeFecha, fechaDeDia, formatoDiaCalendario } from '../../utils/fechas';
import { esRangoValido, filtroMonitorDesdeUrl, filtroMonitorParaUrl } from '../../utils/filtro-monitor-url';
import { formatoMonto } from '../../utils/monto';

/** Lo que muestra cada celda, ya como texto. */
export interface FilaTablaMonitor {
  id: string;
  comprobante: string;
  tipo: string;
  emision: string;
  sucursal: string;
  adquirente: string;
  documento: string;
  total: string;
  estado: string;
  tonoEstado: TonoEstado;
  vencido: boolean;
  codigoRespuesta: string;
  descripcionRespuesta: string;
  intentos: number;
}

type CodigoDeSucursal = (sucursalId: string) => string;

const COLUMNAS: ColumnaTabla<FilaTablaMonitor>[] = [
  { clave: 'comprobante', titulo: MENSAJES_MONITOR.comprobante, movil: 'titulo' },
  { clave: 'emision', titulo: MENSAJES_MONITOR.emision, movil: 'detalle' },
  { clave: 'sucursal', titulo: MENSAJES_MONITOR.sucursalCorta },
  { clave: 'adquirente', titulo: MENSAJES_MONITOR.adquirente },
  { clave: 'total', titulo: MENSAJES_MONITOR.total, movil: 'detalle' },
  { clave: 'estado', titulo: MENSAJES_MONITOR.estado, movil: 'estado' },
  { clave: 'descripcionRespuesta', titulo: MENSAJES_MONITOR.respuesta },
  { clave: 'intentos', titulo: MENSAJES_MONITOR.intentos },
];

const DEFINICION_TIPO: DefinicionFiltro = {
  clave: PARAMETRO_URL_MONITOR.tipo,
  etiqueta: MENSAJES_MONITOR.tipo,
  textoTodos: MENSAJES_MONITOR.todosLosTipos,
  opciones: TIPOS_COMPROBANTE.map((tipo) => ({ valor: tipo, etiqueta: ETIQUETAS_TIPO_COMPROBANTE[tipo] })),
};

const SIN_TOTALES: TotalesPorEstado = { ACEPTADO: 0, ACEPTADO_CON_OBSERVACIONES: 0, ENVIADO: 0, PENDIENTE_ENVIO: 0, RECHAZADO: 0, ANULADO: 0 };

/** `?accion=registro-ventas`: al volver de MFA la lista abre el panel (spec 119b, patrón del 58b). */
const PARAMETRO_ACCION = 'accion';
const ACCION_REGISTRO_VENTAS = 'registro-ventas';
/** La lista de emisores, hermana del monitor bajo `fe`. */
const RUTA_EMISORES_RELATIVA = '../emisores';

/** Monitor de comprobantes con filtros en la URL y totales por estado (spec 58, UI de TR-RF-063; pantalla tipo «Lista»). */
@Component({
  selector: 'vit-monitor-lista',
  imports: [
    ReactiveFormsModule,
    MatButtonModule,
    MatCheckboxModule,
    MatChipsModule,
    MatDatepickerModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    RouterLink,
    SiPermisoDirective,
    AccionesFilaDirective,
    CargandoComponent,
    CeldaTablaDirective,
    ChipEstadoComponent,
    FiltrosComponent,
    TablaComponent,
    TotalesEstadoComponent,
  ],
  providers: [provideFechaPeru()],
  templateUrl: './monitor-lista.page.html',
})
export class MonitorListaPage {
  private readonly monitor = inject(MonitorCliente);
  private readonly router = inject(Router);
  private readonly ruta = inject(ActivatedRoute);
  private readonly sesion = inject(SesionService);
  private readonly avisos = inject(AvisosService);
  private readonly pasoMfa = inject(PasoMfaService);
  private readonly documento = inject(DOCUMENT);
  private readonly panelLateral = inject(PanelLateralService);
  private readonly destruccion = inject(DestroyRef);

  protected readonly mensajes = MENSAJES_MONITOR;
  protected readonly textoRegistroVentas = MENSAJES_REGISTRO_VENTAS.accion;
  protected readonly permisos = PERMISOS_FE_UI;
  protected readonly columnas = COLUMNAS;
  protected readonly tamanoPagina = TAMANO_PAGINA_MONITOR;
  protected readonly tamanosPagina = [TAMANO_PAGINA_MONITOR];
  protected readonly filtros = [DEFINICION_TIPO, this.definicionSucursal()];

  protected readonly filtro = signal<FiltroMonitor>(filtroMonitorDesdeUrl(this.ruta.snapshot.queryParamMap, new Date()));
  /** `vit-filtros` lee su valor inicial una vez: tras corregir la sucursal se vuelve a crear con este contador. */
  protected readonly versionFiltros = signal(0);
  protected readonly valorInicialFiltros = computed(() => valorDeFiltros(this.filtro()));
  protected readonly rango = new FormGroup({
    desde: new FormControl<Date | null>(fechaDeDia(this.filtro().desde)),
    hasta: new FormControl<Date | null>(fechaDeDia(this.filtro().hasta)),
  });
  protected readonly rangoInvalido = signal(false);
  protected readonly etiquetaEstado = computed(() => {
    const estado = this.filtro().estado;
    return estado ? ETIQUETAS_ESTADO_COMPROBANTE[estado] : null;
  });
  /** La URL de la lista con los filtros vigentes, para que el detalle vuelva a ella. */
  protected readonly estadoRetorno = computed(() => {
    const lista = this.router.createUrlTree([], { relativeTo: this.ruta, queryParams: filtroMonitorParaUrl(this.filtro()) });
    return { [ESTADO_RETORNO_MONITOR]: this.router.serializeUrl(lista) };
  });

  protected readonly filas = signal<FilaTablaMonitor[]>([]);
  protected readonly total = signal(0);
  protected readonly totales = signal<TotalesPorEstado>(SIN_TOTALES);
  protected readonly cargando = signal(false);
  protected readonly exportando = signal(false);
  protected readonly error = signal<string | null>(null);
  /** Solo se pinta la respuesta de la última consulta: un filtro rápido no la pisa con una vieja. */
  private consultaActual = 0;
  /** Los totales no dependen del estado ni de la página: no se piden de nuevo si solo cambió eso. */
  private claveTotales: string | null = null;

  constructor() {
    this.ruta.queryParamMap.pipe(takeUntilDestroyed()).subscribe((parametros) => this.alCambiarUrl(parametros));
  }

  /** Solo con las dos fechas: el selector emite al elegir la primera. */
  protected cambiarRango(): void {
    const { desde, hasta } = this.rango.getRawValue();
    if (!desde || !hasta) return;
    const rango = { desde: diaDeFecha(desde), hasta: diaDeFecha(hasta) };
    this.rangoInvalido.set(!esRangoValido(rango));
    if (this.rangoInvalido()) return;
    void this.navegar(rango);
  }

  protected filtrar(valor: ValorFiltros): void {
    void this.navegar({
      tipo: (valor[PARAMETRO_URL_MONITOR.tipo] as TipoComprobante | null) ?? undefined,
      sucursalId: valor[PARAMETRO_URL_MONITOR.sucursalId] ?? undefined,
    });
  }

  protected cambiarVencidos(soloVencidos: boolean): void {
    void this.navegar({ soloVencidos });
  }

  protected elegirEstado(estado: EstadoComprobante | undefined): void {
    void this.navegar({ estado });
  }

  protected paginar({ indice }: CambioPagina): void {
    void this.navegar({ pagina: indice + PRIMERA_PAGINA_MONITOR }, false);
  }

  /** Los filtros aplicados, incluido el de estado. Sin MFA reciente, primero la verificación y vuelta a la lista. */
  protected async exportar(): Promise<void> {
    if (this.exportando()) return;
    if (!this.pasoMfa.vigente()) {
      await this.pasoMfa.verificar();
      return;
    }
    this.exportando.set(true);
    let fallo: ErrorFe | null = null;
    try {
      const { archivo, nombre } = await this.monitor.exportar(sinPagina(this.filtro()));
      descargarArchivo(this.documento, archivo, nombre);
    } catch (error) {
      fallo = aErrorFe(error);
    } finally {
      this.exportando.set(false);
    }
    if (fallo) await this.avisarErrorDeExportacion(fallo);
  }

  /** MFA al abrir el panel, no al descargar: así no se pierde lo elegido. Sin aal2, vuelve con `?accion=registro-ventas`. */
  protected async abrirRegistroVentas(): Promise<void> {
    if (!this.pasoMfa.vigente()) {
      await this.pasoMfa.verificar(this.urlConRegistroVentas());
      return;
    }
    this.abrirPanelRegistroVentas();
  }

  /** Si el MFA vence con el panel abierto, el panel se cierra y se toma el mismo camino que sin MFA. */
  private abrirPanelRegistroVentas(): void {
    const datos: DatosPanelRegistroVentas = { hoy: new Date(), urlEmisores: this.urlEmisores() };
    this.panelLateral
      .abrir<PanelRegistroVentasComponent, DatosPanelRegistroVentas, ResultadoPanelRegistroVentas>(PanelRegistroVentasComponent, { datos })
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destruccion))
      .subscribe((resultado) => {
        if (resultado === CIERRE_POR_MFA) void this.pasoMfa.verificar(this.urlConRegistroVentas());
      });
  }

  /** De vuelta de MFA: quita `accion` conservando los filtros y abre el panel si el permiso y el MFA siguen. */
  private async atenderAccionPedida(): Promise<void> {
    await this.navegar({}, false, true);
    if (this.sesion.tiene(PERMISOS_FE_UI.registroVentas) && this.pasoMfa.vigente()) this.abrirPanelRegistroVentas();
  }

  private urlConRegistroVentas(): string {
    const queryParams = { ...filtroMonitorParaUrl(this.filtro()), [PARAMETRO_ACCION]: ACCION_REGISTRO_VENTAS };
    return this.router.serializeUrl(this.router.createUrlTree([], { relativeTo: this.ruta, queryParams }));
  }

  private urlEmisores(): string {
    return this.router.serializeUrl(this.router.createUrlTree([RUTA_EMISORES_RELATIVA], { relativeTo: this.ruta }));
  }

  private alCambiarUrl(parametros: ParamMap): void {
    const filtro = filtroMonitorDesdeUrl(parametros, new Date());
    this.filtro.set(filtro);
    this.rango.setValue({ desde: fechaDeDia(filtro.desde), hasta: fechaDeDia(filtro.hasta) }, { emitEvent: false });
    if (parametros.get(PARAMETRO_ACCION) === ACCION_REGISTRO_VENTAS) {
      void this.atenderAccionPedida();
      return;
    }
    // Sin rango (o con uno inválido) la URL toma el de por defecto: así se ve y se comparte.
    if (parametros.get(PARAMETRO_URL_MONITOR.desde) !== filtro.desde || parametros.get(PARAMETRO_URL_MONITOR.hasta) !== filtro.hasta) {
      void this.navegar({}, false, true);
      return;
    }
    void this.cargar(filtro);
  }

  private async cargar(filtro: FiltroMonitor): Promise<void> {
    const consulta = ++this.consultaActual;
    this.cargando.set(true);
    this.error.set(null);
    try {
      const [listado] = await Promise.all([this.monitor.listar(filtro), this.cargarTotales(filtro)]);
      if (consulta !== this.consultaActual) return;
      const codigoDe = this.codigoDeSucursal();
      this.filas.set(listado.items.map((fila) => filaDe(fila, codigoDe)));
      this.total.set(listado.total);
    } catch (error) {
      if (consulta !== this.consultaActual) return;
      await this.mostrarErrorDeCarga(aErrorFe(error));
    } finally {
      if (consulta === this.consultaActual) this.cargando.set(false);
    }
  }

  private async cargarTotales(filtro: FiltroMonitor): Promise<void> {
    const clave = JSON.stringify({ ...sinPagina(filtro), estado: undefined });
    if (clave === this.claveTotales) return;
    this.claveTotales = null;
    this.totales.set(await this.monitor.totales(sinPagina(filtro)));
    this.claveTotales = clave;
  }

  /** 403 de alcance: la lista vuelve a la sucursal del usuario. Otro error queda en la página. */
  private async mostrarErrorDeCarga(error: ErrorFe): Promise<void> {
    this.filas.set([]);
    this.total.set(0);
    if (error.codigo !== CODIGOS_ERROR_MONITOR.sucursalFueraDeAlcance) {
      this.error.set(error.message);
      return;
    }
    await this.navegar({ sucursalId: this.sesion.contexto()?.sucursalActual ?? undefined });
    this.versionFiltros.update((version) => version + 1);
    await this.avisos.advertencia(error.message);
  }

  /** El MFA pudo vencer entre la carga del contexto y el clic: el mismo camino que sin MFA. */
  private async avisarErrorDeExportacion(error: ErrorFe): Promise<void> {
    if (error.codigo === CODIGOS_ERROR_MONITOR.mfaRequerida) {
      await this.pasoMfa.verificar();
      return;
    }
    await this.avisos.error(MENSAJES_ACCIONES_MONITOR.noSePudoExportar, error.message);
  }

  /** Todo cambio de filtro vuelve a la página 1; paginar no. */
  private navegar(cambios: Partial<FiltroMonitor>, aPrimeraPagina = true, reemplazar = false): Promise<boolean> {
    const filtro = { ...this.filtro(), ...(aPrimeraPagina ? { pagina: PRIMERA_PAGINA_MONITOR } : {}), ...cambios };
    return this.router.navigate([], { relativeTo: this.ruta, queryParams: filtroMonitorParaUrl(filtro), replaceUrl: reemplazar });
  }

  private codigoDeSucursal(): CodigoDeSucursal {
    const codigos = new Map((this.sesion.contexto()?.sucursales ?? []).map((sucursal) => [sucursal.id, sucursal.codigo]));
    return (sucursalId) => codigos.get(sucursalId) ?? MENSAJES_MONITOR.sinDato;
  }

  private definicionSucursal(): DefinicionFiltro {
    const sucursales = this.sesion.contexto()?.sucursales ?? [];
    return {
      clave: PARAMETRO_URL_MONITOR.sucursalId,
      etiqueta: MENSAJES_MONITOR.sucursal,
      textoTodos: MENSAJES_MONITOR.todasLasSucursales,
      opciones: sucursales.map((sucursal) => ({ valor: sucursal.id, etiqueta: `${sucursal.codigo} · ${sucursal.nombre}` })),
    };
  }
}

function sinPagina({ desde, hasta, sucursalId, tipo, estado, soloVencidos }: FiltroMonitor): FiltroMonitorSinPagina {
  return { desde, hasta, sucursalId, tipo, estado, soloVencidos };
}

function valorDeFiltros(filtro: FiltroMonitor): Record<string, string | null> {
  return {
    [PARAMETRO_URL_MONITOR.tipo]: filtro.tipo ?? null,
    [PARAMETRO_URL_MONITOR.sucursalId]: filtro.sucursalId ?? null,
  };
}

function filaDe(fila: FilaMonitor, codigoDe: CodigoDeSucursal): FilaTablaMonitor {
  return {
    id: fila.id,
    comprobante: fila.numero,
    tipo: ETIQUETAS_TIPO_COMPROBANTE[fila.tipo],
    emision: formatoDiaCalendario(fila.fechaEmision),
    sucursal: codigoDe(fila.sucursalId),
    adquirente: fila.adquirente.nombre,
    documento: documentoDelAdquirente(fila.adquirente),
    total: formatoMonto(fila.total, fila.moneda),
    estado: ETIQUETAS_ESTADO_COMPROBANTE[fila.estado],
    tonoEstado: TONOS_ESTADO_COMPROBANTE[fila.estado],
    vencido: fila.vencido,
    codigoRespuesta: fila.codigoRespuesta ?? MENSAJES_MONITOR.sinDato,
    descripcionRespuesta: fila.descripcionRespuesta ?? '',
    intentos: fila.intentos,
  };
}
