import { Component, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { SesionService } from '@vitrina/shared/auth';
import { CargandoComponent, GrupoPlegableComponent, SeccionPlegableComponent } from '@vitrina/shared/ui';
import { SeccionDireccionesComponent } from '../../components/seccion-direcciones/seccion-direcciones.component';
import { aErrorCms } from '../../models/error-cms';
import { MENSAJES_SITIO_DETALLE } from '../../models/mensajes-sitio';
import { PERMISOS_CMS_UI } from '../../models/permisos-cms';
import { PARAMETRO_SITIO_ID } from '../../models/rutas-sitio';
import { subdominioDe, type Sitio } from '../../models/sitio';
import { SitiosCliente } from '../../services/sitios.cliente';
import { resumenDirecciones, seccionInicial, type SeccionSitio } from '../../utils/resumenes-sitio';

type SeccionesExpandidas = Record<SeccionSitio, boolean>;

/** Página de un sitio: direcciones y marca en secciones plegables (spec 83b, UI de TR-RF-117/118/119). */
@Component({
  selector: 'vit-sitio-detalle',
  imports: [MatButtonModule, MatIconModule, RouterLink, CargandoComponent, GrupoPlegableComponent, SeccionPlegableComponent, SeccionDireccionesComponent],
  templateUrl: './sitio-detalle.page.html',
})
export class SitioDetallePage {
  private readonly sitiosCliente = inject(SitiosCliente);
  private readonly sitioId = inject(ActivatedRoute).snapshot.paramMap.get(PARAMETRO_SITIO_ID) ?? '';

  protected readonly mensajes = MENSAJES_SITIO_DETALLE;
  protected readonly editable = inject(SesionService).tiene(PERMISOS_CMS_UI.configurar);
  protected readonly sitio = signal<Sitio | null>(null);
  protected readonly cargando = signal(true);
  protected readonly errorCarga = signal<string | null>(null);
  /** Se fija con la primera lectura; después manda lo que abra o cierre el usuario. */
  protected readonly expandidas = signal<SeccionesExpandidas>({ direcciones: false, marca: false });

  protected readonly host = computed(() => {
    const sitio = this.sitio();
    return sitio ? (subdominioDe(sitio)?.host ?? sitio.subdominio) : '';
  });
  protected readonly resumenDirecciones = computed(() => {
    const sitio = this.sitio();
    return sitio ? resumenDirecciones(sitio) : '';
  });

  constructor() {
    void this.cargar();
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
