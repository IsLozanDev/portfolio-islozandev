import { CdkConnectedOverlay, CdkOverlayOrigin, type ConnectedPosition } from '@angular/cdk/overlay';
import {
  afterNextRender,
  Component,
  computed,
  DestroyRef,
  type ElementRef,
  inject,
  Injector,
  input,
  output,
  signal,
  viewChild,
  viewChildren,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { ANCHO_MENU_OCULTO_PX } from '../../models/medidas-shell';
import { MENSAJES_SHELL, mensajeInsigniaMenu } from '../../models/mensajes-shell';
import type { NodoMenu } from '../../models/nodo-menu';
import { InsigniasMenuService } from '../../services/insignias-menu.service';
import { RutaActualService } from '../../services/ruta-actual.service';
import { esRutaExacta, gruposDeRuta } from '../../utils/buscar-en-menu';
import { insigniaDe } from '../../utils/insignias-menu';

/** Relleno inicial de un enlace del panel (12 px) más un escalón por nivel de anidación. */
const SANGRIA_BASE_PX = 12;
const SANGRIA_POR_NIVEL_PX = 16;
const INICIAL_MARCA = 'V';

/** Al pasar el mouse: abrir espera un respiro para no saltar al cruzar el riel; cerrar deja tiempo de llegar al panel. */
export const RETARDO_APERTURA_MS = 100;
export const RETARDO_CIERRE_MS = 200;

/** Los botones miden 40 px y van centrados en la franja: el panel empieza 8 px a la derecha de la franja, sin taparla. */
const ANCHO_BOTON_RIEL_PX = 40;
const SEPARACION_PANEL_PX = 8;
const DESPLAZAMIENTO_PANEL_PX = (ANCHO_MENU_OCULTO_PX - ANCHO_BOTON_RIEL_PX) / 2 + SEPARACION_PANEL_PX;

/** Alineado por arriba con el botón; si no cabe hacia abajo, por abajo. */
const POSICIONES_PANEL: ConnectedPosition[] = [
  { originX: 'end', originY: 'top', overlayX: 'start', overlayY: 'top', offsetX: DESPLAZAMIENTO_PANEL_PX },
  { originX: 'end', originY: 'bottom', overlayX: 'start', overlayY: 'bottom', offsetX: DESPLAZAMIENTO_PANEL_PX },
];

/** Un clic disparado con Enter, Espacio o un lector de pantalla no cuenta pulsaciones del mouse. */
const DETALLE_CLIC_DE_TECLADO = 0;

interface EntradaSubmenu {
  nodo: NodoMenu;
  nivel: number;
}

interface SubmenuAbierto {
  grupo: NodoMenu;
  origen: CdkOverlayOrigin;
  /** Abierto o confirmado con clic o teclado: otro clic en el mismo botón lo cierra. */
  fijado: boolean;
}

let siguienteInstancia = 0;

/**
 * Franja de iconos del menú oculto en escritorio: un botón por nodo de primer nivel. Un grupo abre a su
 * derecha un panel flotante con todo su subárbol, al pasar el mouse, con clic o con el teclado. Sin fondo:
 * el riel sigue recibiendo el mouse y otro grupo cambia de panel al instante.
 */
@Component({
  selector: 'vit-riel-menu',
  imports: [CdkConnectedOverlay, CdkOverlayOrigin, MatButtonModule, MatIconModule, MatTooltipModule, RouterLink, RouterLinkActive],
  templateUrl: './riel-menu.component.html',
  styleUrl: './riel-menu.component.css',
})
export class RielMenuComponent {
  readonly nodos = input.required<NodoMenu[]>();
  readonly buscar = output<void>();

  private readonly urlActual = inject(RutaActualService).url;
  private readonly insignias = inject(InsigniasMenuService).insignias;
  private readonly injector = inject(Injector);
  private readonly origenes = viewChildren(CdkOverlayOrigin);
  private readonly panel = viewChild<ElementRef<HTMLElement>>('panel');
  private temporizadorApertura: ReturnType<typeof setTimeout> | undefined;
  private temporizadorCierre: ReturnType<typeof setTimeout> | undefined;

  protected readonly mensajes = MENSAJES_SHELL;
  protected readonly inicialMarca = INICIAL_MARCA;
  protected readonly posicionesPanel = POSICIONES_PANEL;
  protected readonly margenPanel = SEPARACION_PANEL_PX;
  protected readonly idPanel = `vit-panel-riel-${siguienteInstancia++}`;
  protected readonly esRutaExacta = esRutaExacta;
  protected readonly gruposActivos = computed(() => gruposDeRuta(this.nodos(), this.urlActual()));
  protected readonly abierto = signal<SubmenuAbierto | null>(null);
  protected readonly entradasPanel = computed(() => aplanar(this.abierto()?.grupo.hijos ?? [], 0));

  constructor() {
    inject(DestroyRef).onDestroy(() => this.cancelarTemporizadores());
  }

  protected insignia(nodo: NodoMenu): number {
    return insigniaDe(nodo, this.insignias());
  }

  /** En el riel solo hay ícono: el nombre accesible lleva el número. */
  protected etiqueta(nodo: NodoMenu): string {
    const cantidad = this.insignia(nodo);
    return cantidad > 0 ? `${nodo.nombre}, ${mensajeInsigniaMenu(cantidad)}` : nodo.nombre;
  }

  protected sangria(nivel: number): number {
    return SANGRIA_BASE_PX + nivel * SANGRIA_POR_NIVEL_PX;
  }

  protected estaAbierto(grupo: NodoMenu): boolean {
    return this.abierto()?.grupo.codigo === grupo.codigo;
  }

  /** Con un panel ya abierto cambia al instante; si no, abre tras el retardo. */
  protected alEntrarAGrupo(grupo: NodoMenu, origen: CdkOverlayOrigin): void {
    this.cancelarTemporizadores();
    if (this.estaAbierto(grupo)) return;
    if (this.abierto()) {
      this.abrir(grupo, origen, false);
      return;
    }
    this.temporizadorApertura = setTimeout(() => this.abrir(grupo, origen, false), RETARDO_APERTURA_MS);
  }

  /** El clic sobre un panel abierto al pasar el mouse lo fija; sobre uno fijado, lo cierra. */
  protected alPulsarGrupo(evento: MouseEvent, grupo: NodoMenu, origen: CdkOverlayOrigin): void {
    this.cancelarTemporizadores();
    if (this.estaAbierto(grupo) && this.abierto()?.fijado) {
      this.cerrar();
      return;
    }
    this.abrir(grupo, origen, true);
    if (evento.detail === DETALLE_CLIC_DE_TECLADO) this.enfocarPrimerEnlaceAlPintar();
  }

  /** Enter y Espacio llegan como clic; la flecha abajo abre y entra al panel. */
  protected alPulsarTeclaEnGrupo(evento: KeyboardEvent, grupo: NodoMenu, origen: CdkOverlayOrigin): void {
    if (evento.key !== 'ArrowDown') return;
    evento.preventDefault();
    this.cancelarTemporizadores();
    this.abrir(grupo, origen, true);
    this.enfocarPrimerEnlaceAlPintar();
  }

  protected programarCierre(): void {
    this.cancelarTemporizadores();
    if (!this.abierto()) return;
    this.temporizadorCierre = setTimeout(() => this.cerrar(), RETARDO_CIERRE_MS);
  }

  protected cancelarCierre(): void {
    clearTimeout(this.temporizadorCierre);
  }

  /** Un clic en otro botón de grupo no cierra: ese botón cambia de panel. */
  protected alPulsarFuera(evento: MouseEvent): void {
    if (this.esBotonDeGrupo(evento.target)) return;
    this.cerrar();
  }

  /** El CDK manda aquí todas las teclas de la página mientras el panel está abierto. */
  protected alPulsarTeclaEnPanel(evento: KeyboardEvent): void {
    if (evento.key === 'Escape') {
      this.cerrarConEscape(evento);
      return;
    }
    if (!this.panelContiene(evento.target)) return;
    switch (evento.key) {
      case 'ArrowDown':
        this.moverFoco(evento, 1);
        return;
      case 'ArrowUp':
        this.moverFoco(evento, -1);
        return;
      case 'Tab':
        this.salirConTabulador(evento);
        return;
    }
  }

  protected cerrar(): void {
    this.cancelarTemporizadores();
    this.abierto.set(null);
  }

  /** El overlay se soltó: el estado lo sigue sin cancelar una apertura ya programada en otro grupo. */
  protected alDesprenderPanel(): void {
    this.abierto.set(null);
  }

  private abrir(grupo: NodoMenu, origen: CdkOverlayOrigin, fijado: boolean): void {
    this.abierto.set({ grupo, origen, fijado });
  }

  /** El foco vuelve al botón solo si estaba en el panel: un panel abierto al pasar el mouse no lo roba. */
  private cerrarConEscape(evento: KeyboardEvent): void {
    evento.preventDefault();
    if (this.panelContiene(document.activeElement)) {
      this.devolverFocoYCerrar();
      return;
    }
    this.cerrar();
  }

  private moverFoco(evento: KeyboardEvent, paso: number): void {
    evento.preventDefault();
    const enlaces = this.enlacesDelPanel();
    const actual = enlaces.findIndex((enlace) => enlace === document.activeElement);
    const siguiente = Math.min(Math.max(actual + paso, 0), enlaces.length - 1);
    enlaces[siguiente]?.focus();
  }

  /** Tab recorre los enlaces; al salir por un extremo vuelve al botón del grupo y cierra. */
  private salirConTabulador(evento: KeyboardEvent): void {
    const enlaces = this.enlacesDelPanel();
    const extremo = evento.shiftKey ? enlaces[0] : enlaces.at(-1);
    if (document.activeElement !== extremo) return;
    evento.preventDefault();
    this.devolverFocoYCerrar();
  }

  private devolverFocoYCerrar(): void {
    this.abierto()?.origen.elementRef.nativeElement.focus();
    this.cerrar();
  }

  private enfocarPrimerEnlaceAlPintar(): void {
    afterNextRender(() => this.enlacesDelPanel()[0]?.focus(), { injector: this.injector });
  }

  private enlacesDelPanel(): HTMLAnchorElement[] {
    return [...(this.panel()?.nativeElement.querySelectorAll('a') ?? [])];
  }

  private esBotonDeGrupo(objetivo: EventTarget | null): boolean {
    return objetivo instanceof Node && this.origenes().some((origen) => origen.elementRef.nativeElement.contains(objetivo));
  }

  private panelContiene(objetivo: EventTarget | null): boolean {
    return objetivo instanceof Node && (this.panel()?.nativeElement.contains(objetivo) ?? false);
  }

  private cancelarTemporizadores(): void {
    clearTimeout(this.temporizadorApertura);
    clearTimeout(this.temporizadorCierre);
  }
}

function aplanar(nodos: readonly NodoMenu[], nivel: number): EntradaSubmenu[] {
  return nodos.flatMap((nodo) => [{ nodo, nivel }, ...aplanar(nodo.hijos, nivel + 1)]);
}
