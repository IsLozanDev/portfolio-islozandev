import { Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatIconModule } from '@angular/material/icon';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { SiPermisoDirective } from '@vitrina/shared/auth';
import {
  AccionesFilaDirective,
  CeldaTablaDirective,
  FiltrosComponent,
  TablaComponent,
  type CambioPagina,
  type ColumnaTabla,
  type DefinicionFiltro,
  type TonoEstado,
  type ValorFiltros,
} from '@vitrina/shared/ui';
import { map } from 'rxjs';
import { ChipPlazoArcoComponent } from '../../components/chip-plazo-arco/chip-plazo-arco.component';
import { DERECHOS_ARCO, ETIQUETAS_CANAL_ARCO, ETIQUETAS_DERECHO_ARCO, type DerechoArco } from '../../models/derechos-arco';
import { aErrorArco } from '../../models/error-arco';
import { ESTADOS_ARCO, ETIQUETAS_ESTADO_ARCO, TONOS_ESTADO_ARCO } from '../../models/estados-arco';
import { COLUMNAS_BANDEJA_ARCO, MENSAJES_BANDEJA_ARCO, textoTitular, TITULOS_ARCO } from '../../models/mensajes-arco';
import { PERMISOS_ARCO_UI } from '../../models/permisos-arco';
import type { SolicitudArcoListada } from '../../models/solicitud-arco';
import { ArcoCliente } from '../../services/arco.cliente';
import {
  consultaDe,
  filtroDesdeUrl,
  PARAMETRO_URL,
  parametrosUrlDe,
  valorFiltroDe,
  VISTA_ABIERTAS,
  vistaDesdeFiltro,
  type FiltroBandeja,
} from '../../utils/filtro-bandeja';
import { formatearDia } from '../../utils/formato-arco';
import type { DatosPlazoArco } from '../../utils/plazo-arco';

/** Lo que muestra cada celda, ya como texto; `datosPlazo` alimenta el chip de plazo. */
export interface FilaSolicitudArco {
  id: string;
  numero: string;
  derecho: string;
  titular: string;
  canal: string;
  estado: string;
  tonoEstado: TonoEstado;
  recibidaEn: string;
  plazo: string;
  venceEn: string;
  datosPlazo: DatosPlazoArco;
}

/** En celular: número, titular, estado y plazo (spec 67). */
const COLUMNAS: ColumnaTabla<FilaSolicitudArco>[] = [
  { clave: 'numero', titulo: COLUMNAS_BANDEJA_ARCO.numero, movil: 'titulo', ordenable: false },
  { clave: 'derecho', titulo: COLUMNAS_BANDEJA_ARCO.derecho, ordenable: false },
  { clave: 'titular', titulo: COLUMNAS_BANDEJA_ARCO.titular, movil: 'detalle', ordenable: false },
  { clave: 'canal', titulo: COLUMNAS_BANDEJA_ARCO.canal, ordenable: false },
  { clave: 'estado', titulo: COLUMNAS_BANDEJA_ARCO.estado, movil: 'estado', tono: (fila) => fila.tonoEstado, ordenable: false },
  { clave: 'recibidaEn', titulo: COLUMNAS_BANDEJA_ARCO.recibidaEn, ordenable: false },
  { clave: 'plazo', titulo: COLUMNAS_BANDEJA_ARCO.plazo, movil: 'detalle', ordenable: false },
  { clave: 'venceEn', titulo: COLUMNAS_BANDEJA_ARCO.venceEn, ordenable: false },
];

const FILTROS: DefinicionFiltro[] = [
  {
    clave: PARAMETRO_URL.estado,
    etiqueta: MENSAJES_BANDEJA_ARCO.filtroEstado,
    textoTodos: MENSAJES_BANDEJA_ARCO.vistaTodas,
    opciones: [
      { valor: VISTA_ABIERTAS, etiqueta: MENSAJES_BANDEJA_ARCO.vistaAbiertas },
      ...ESTADOS_ARCO.map((estado) => ({ valor: estado, etiqueta: ETIQUETAS_ESTADO_ARCO[estado] })),
    ],
  },
  {
    clave: PARAMETRO_URL.derecho,
    etiqueta: MENSAJES_BANDEJA_ARCO.filtroDerecho,
    textoTodos: MENSAJES_BANDEJA_ARCO.todos,
    opciones: DERECHOS_ARCO.map((derecho) => ({ valor: derecho, etiqueta: ETIQUETAS_DERECHO_ARCO[derecho] })),
  },
];

/** Bandeja de solicitudes ARCO del tenant (spec 67, pantalla tipo «lista»). Por defecto, las abiertas por vencimiento. */
@Component({
  selector: 'vit-arco-bandeja',
  imports: [
    MatButtonModule,
    MatCheckboxModule,
    MatIconModule,
    RouterLink,
    SiPermisoDirective,
    AccionesFilaDirective,
    CeldaTablaDirective,
    FiltrosComponent,
    TablaComponent,
    ChipPlazoArcoComponent,
  ],
  templateUrl: './arco-bandeja.page.html',
})
export class ArcoBandejaPage {
  private readonly arco = inject(ArcoCliente);
  private readonly router = inject(Router);
  private readonly ruta = inject(ActivatedRoute);

  protected readonly titulo = TITULOS_ARCO.bandeja;
  protected readonly mensajes = MENSAJES_BANDEJA_ARCO;
  protected readonly permisos = PERMISOS_ARCO_UI;
  protected readonly columnas = COLUMNAS;
  protected readonly filtros = FILTROS;

  protected readonly filtro = signal<FiltroBandeja>(filtroDesdeUrl(this.ruta.snapshot.queryParamMap));
  protected readonly valorInicialFiltros = {
    [PARAMETRO_URL.estado]: valorFiltroDe(this.filtro().vista),
    [PARAMETRO_URL.derecho]: this.filtro().derecho,
  };
  private readonly cargadas = signal<{ filas: FilaSolicitudArco[]; total: number }>({ filas: [], total: 0 });
  protected readonly filas = computed(() => this.cargadas().filas);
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
    const derecho = (valor[PARAMETRO_URL.derecho] as DerechoArco | null) ?? null;
    this.navegar({ ...this.filtro(), vista: vistaDesdeFiltro(valor[PARAMETRO_URL.estado]), derecho, pagina: 1 });
  }

  protected cambiarVencidas(soloVencidas: boolean): void {
    this.navegar({ ...this.filtro(), soloVencidas, pagina: 1 });
  }

  protected paginar({ indice, tamano }: CambioPagina): void {
    this.navegar({ ...this.filtro(), pagina: indice + 1, tamano });
  }

  private navegar(filtro: FiltroBandeja): void {
    void this.router.navigate([], { relativeTo: this.ruta, queryParams: parametrosUrlDe(filtro) });
  }

  private async cargar(): Promise<void> {
    const consulta = ++this.consultaActual;
    this.cargando.set(true);
    this.error.set(null);
    try {
      const pagina = await this.arco.listar(consultaDe(this.filtro()));
      if (consulta !== this.consultaActual) return;
      this.cargadas.set({ filas: pagina.items.map(filaDe), total: pagina.total });
    } catch (error) {
      if (consulta !== this.consultaActual) return;
      this.cargadas.set({ filas: [], total: 0 });
      this.error.set(aErrorArco(error).message);
    } finally {
      if (consulta === this.consultaActual) this.cargando.set(false);
    }
  }
}

function filaDe(solicitud: SolicitudArcoListada): FilaSolicitudArco {
  const { titular } = solicitud;
  return {
    id: solicitud.id,
    numero: solicitud.numero,
    derecho: ETIQUETAS_DERECHO_ARCO[solicitud.derecho],
    titular: textoTitular(titular.nombre, titular.tipoDocumento, titular.numeroDocumento),
    canal: ETIQUETAS_CANAL_ARCO[solicitud.canal],
    estado: ETIQUETAS_ESTADO_ARCO[solicitud.estado],
    tonoEstado: TONOS_ESTADO_ARCO[solicitud.estado],
    recibidaEn: formatearDia(solicitud.recibidaEn),
    plazo: '',
    venceEn: formatearDia(solicitud.venceEn),
    datosPlazo: solicitud,
  };
}
