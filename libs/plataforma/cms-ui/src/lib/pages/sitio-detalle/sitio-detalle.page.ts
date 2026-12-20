import { Component, computed, inject, signal, viewChild } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { SesionService } from '@vitrina/shared/auth';
import {
  CargandoComponent,
  ChipEstadoComponent,
  GrupoPlegableComponent,
  SeccionPlegableComponent,
  type ConCambiosSinGuardar,
} from '@vitrina/shared/ui';
import { SeccionDireccionesComponent } from '../../components/seccion-direcciones/seccion-direcciones.component';
import { SeccionMarcaComponent } from '../../components/seccion-marca/seccion-marca.component';
import { SeccionMarcoComponent } from '../../components/seccion-marco/seccion-marco.component';
import { aErrorCms } from '../../models/error-cms';
import { faltaLibroReclamaciones, resumenDeMarco } from '../../models/marco';
import { MENSAJES_MARCA, MENSAJES_SITIO_DETALLE } from '../../models/mensajes-sitio';
import { PERMISOS_CMS_UI } from '../../models/permisos-cms';
import { PARAMETRO_SITIO_ID } from '../../models/rutas-sitio';
import { hostSubdominioDe, type Sitio } from '../../models/sitio';
import { SitiosCliente } from '../../services/sitios.cliente';
import { contrasteInsuficiente } from '@vitrina/plataforma/cms-render';
import { resumenDirecciones, resumenMarca, seccionInicial, type SeccionSitio } from '../../utils/resumenes-sitio';

type SeccionesExpandidas = Record<SeccionSitio, boolean>;

/** Página de un sitio: direcciones, marca y cabecera y pie en secciones plegables (specs 83b y 84d, UI de TR-RF-117/118/119). */
@Component({
  selector: 'vit-sitio-detalle',
  imports: [
    MatButtonModule,
    MatIconModule,
    RouterLink,
    CargandoComponent,
    ChipEstadoComponent,
    GrupoPlegableComponent,
    SeccionPlegableComponent,
    SeccionDireccionesComponent,
    SeccionMarcaComponent,
    SeccionMarcoComponent,
  ],
  templateUrl: './sitio-detalle.page.html',
})
export class SitioDetallePage implements ConCambiosSinGuardar {
  private readonly seccionMarca = viewChild(SeccionMarcaComponent);
  private readonly seccionMarco = viewChild(SeccionMarcoComponent);
  private readonly sitiosCliente = inject(SitiosCliente);
  private readonly sitioId = inject(ActivatedRoute).snapshot.paramMap.get(PARAMETRO_SITIO_ID) ?? '';

  protected readonly mensajes = MENSAJES_SITIO_DETALLE;
  protected readonly textoContrasteBajo = MENSAJES_MARCA.contrasteBajo;
  protected readonly editable = inject(SesionService).tiene(PERMISOS_CMS_UI.configurar);
  protected readonly sitio = signal<Sitio | null>(null);
  protected readonly cargando = signal(true);
  protected readonly errorCarga = signal<string | null>(null);
  /** Se fija con la primera lectura; después manda lo que abra o cierre el usuario. */
  protected readonly expandidas = signal<SeccionesExpandidas>({ direcciones: false, marca: false, marco: false });

  protected readonly host = computed(() => {
    const sitio = this.sitio();
    return sitio ? hostSubdominioDe(sitio) : '';
  });
  protected readonly resumenDirecciones = computed(() => {
    const sitio = this.sitio();
    return sitio ? resumenDirecciones(sitio) : '';
  });
  protected readonly resumenMarca = computed(() => {
    const sitio = this.sitio();
    return sitio ? resumenMarca(sitio.marca) : '';
  });
  protected readonly resumenMarco = computed(() => {
    const sitio = this.sitio();
    return sitio ? resumenDeMarco(sitio.marco) : '';
  });
  protected readonly sinLibro = computed(() => {
    const sitio = this.sitio();
    return sitio !== null && faltaLibroReclamaciones(sitio.marco);
  });
  /** Del primario guardado: el de la sección contraída. El que se edita avisa dentro de la sección. */
  protected readonly contrasteBajo = computed(() => {
    const sitio = this.sitio();
    return sitio !== null && contrasteInsuficiente(sitio.marca.colorPrimario) !== null;
  });

  constructor() {
    void this.cargar();
  }

  tieneCambiosSinGuardar(): boolean {
    return (this.seccionMarca()?.tieneCambios() ?? false) || (this.seccionMarco()?.tieneCambios() ?? false);
  }

  protected alternar(seccion: SeccionSitio, expandida: boolean): void {
    this.expandidas.update((actuales) => ({ ...actuales, [seccion]: expandida }));
  }

  protected async recargar(): Promise<void> {
    try {
      this.sitio.set(await this.sitiosCliente.obtener(this.sitioId));
    } catch (error) {
      this.errorCarga.set(aErrorCms(error).message);
    }
  }

  private async cargar(): Promise<void> {
    try {
      const sitio = await this.sitiosCliente.obtener(this.sitioId);
      this.sitio.set(sitio);
      this.alternar(seccionInicial(sitio), true);
    } catch (error) {
      this.errorCarga.set(aErrorCms(error).message);
    } finally {
      this.cargando.set(false);
    }
  }
}
