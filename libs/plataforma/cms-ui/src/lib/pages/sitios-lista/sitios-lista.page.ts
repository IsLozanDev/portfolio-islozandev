import { Component, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { SesionService } from '@vitrina/shared/auth';
import {
  AccionesFilaDirective,
  AvisosService,
  CeldaTablaDirective,
  ChipEstadoComponent,
  EstadoVacioComponent,
  PanelLateralService,
  TablaComponent,
  type ColumnaTabla,
  type TonoEstado,
} from '@vitrina/shared/ui';
import { firstValueFrom } from 'rxjs';
import { PanelCrearSitioComponent, type DatosPanelCrearSitio } from '../../components/panel-crear-sitio/panel-crear-sitio.component';
import { aErrorCms } from '../../models/error-cms';
import { ETIQUETAS_ESTADO_DOMINIO, TONOS_ESTADO_DOMINIO, type EstadoDominioVigente } from '../../models/estado-dominio';
import { MENSAJES_SITIOS_LISTA, textoSinSitios } from '../../models/mensajes-sitio';
import { PERMISOS_CMS_UI } from '../../models/permisos-cms';
import { dominioPropioDe, subdominioDe, type ProductoConSitio, type Sitio } from '../../models/sitio';
import { SitiosCliente } from '../../services/sitios.cliente';

/** Lo que muestra cada celda, ya como texto. */
export interface FilaSitio {
  sitioId: string;
  producto: string;
  subdominio: string;
  dominioPropio: string;
  estadoDominioPropio: string | null;
  tonoDominioPropio: TonoEstado | null;
  tipografia: string;
}

const COLUMNAS: ColumnaTabla<FilaSitio>[] = [
  { clave: 'producto', titulo: MENSAJES_SITIOS_LISTA.producto, movil: 'titulo' },
  { clave: 'subdominio', titulo: MENSAJES_SITIOS_LISTA.subdominio, movil: 'detalle' },
  { clave: 'dominioPropio', titulo: MENSAJES_SITIOS_LISTA.dominioPropio, movil: 'estado' },
  { clave: 'tipografia', titulo: MENSAJES_SITIOS_LISTA.tipografia },
];

/** Sitios públicos del tenant, uno por producto (spec 83b, UI de TR-RF-117). Pocos: sin paginar. */
@Component({
  selector: 'vit-sitios-lista',
  imports: [MatButtonModule, MatIconModule, RouterLink, AccionesFilaDirective, CeldaTablaDirective, ChipEstadoComponent, EstadoVacioComponent, TablaComponent],
  templateUrl: './sitios-lista.page.html',
})
export class SitiosListaPage {
  private readonly sitiosCliente = inject(SitiosCliente);
  private readonly panel = inject(PanelLateralService);
  private readonly avisos = inject(AvisosService);
  private readonly router = inject(Router);
  private readonly ruta = inject(ActivatedRoute);

  protected readonly mensajes = MENSAJES_SITIOS_LISTA;
  protected readonly columnas = COLUMNAS;

  private readonly sitios = signal<readonly Sitio[]>([]);
  private readonly productos = signal<readonly ProductoConSitio[]>([]);
  private readonly puedeConfigurar = inject(SesionService).tiene(PERMISOS_CMS_UI.configurar);
  protected readonly cargando = signal(true);
  protected readonly error = signal<string | null>(null);

  protected readonly filas = computed(() => this.sitios().map(filaDe));
  protected readonly puedeCrear = computed(() => this.puedeConfigurar && this.productos().length > 0);
  protected readonly sinProductos = computed(() => this.productos().length === 0);
  protected readonly textoSinSitios = computed(() => textoSinSitios(this.productos().map((producto) => producto.productoNombre)));

  constructor() {
    void this.cargar();
  }

  protected async abrirCrear(): Promise<void> {
    const referencia = this.panel.abrir<PanelCrearSitioComponent, DatosPanelCrearSitio, Sitio>(PanelCrearSitioComponent, {
      datos: { productos: this.productos() },
    });
    const sitio = await firstValueFrom(referencia.afterClosed());
    if (!sitio) return;
    this.avisos.toast('exito', MENSAJES_SITIOS_LISTA.sitioCreado);
    await this.abrirDetalle(sitio.id);
  }

  private async cargar(): Promise<void> {
    try {
      const [sitios, productos] = await Promise.all([this.sitiosCliente.listar(), this.sitiosCliente.productosConSitio()]);
      this.sitios.set(sitios);
      this.productos.set(productos);
      if (sitios.length === 1 && productos.length === 0) await this.abrirDetalle(sitios[0].id, { replaceUrl: true });
    } catch (error) {
      this.error.set(aErrorCms(error).message);
    } finally {
      this.cargando.set(false);
    }
  }

  private async abrirDetalle(sitioId: string, opciones: { replaceUrl?: boolean } = {}): Promise<void> {
    await this.router.navigate([sitioId], { relativeTo: this.ruta, ...opciones });
  }
}

function filaDe(sitio: Sitio): FilaSitio {
  const propio = dominioPropioDe(sitio);
  const estado = propio?.estado as EstadoDominioVigente | undefined;
  return {
    sitioId: sitio.id,
    producto: sitio.productoNombre,
    subdominio: subdominioDe(sitio)?.host ?? sitio.subdominio,
    dominioPropio: propio?.host ?? MENSAJES_SITIOS_LISTA.sinDominioPropio,
    estadoDominioPropio: estado ? ETIQUETAS_ESTADO_DOMINIO[estado] : null,
    tonoDominioPropio: estado ? TONOS_ESTADO_DOMINIO[estado] : null,
    tipografia: sitio.marca.tipografia,
  };
}
