import { Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { CONFIG_AUTH } from '@vitrina/shared/auth';
import { CargandoComponent, ChipEstadoComponent, GrupoPlegableComponent, SeccionPlegableComponent } from '@vitrina/shared/ui';
import { ChipPlazoIncidenteComponent } from '../../components/chip-plazo-incidente/chip-plazo-incidente.component';
import { aErrorIncidente } from '../../models/error-incidente';
import type { IncidenteDetalle } from '../../models/incidente';
import { MENSAJES_DETALLE_INCIDENTE } from '../../models/mensajes-incidentes';
import { IncidentesCliente } from '../../services/incidentes.cliente';
import { NINGUNA_SECCION_EXPANDIDA, seccionesExpandidasDe, type SeccionesExpandidas, type SeccionIncidente } from '../../utils/secciones-incidente';
import { vistaDe } from '../../utils/vista-incidente';

const PARAMETRO_INCIDENTE = 'id';

/**
 * Detalle de un incidente de seguridad de datos (spec 66): secciones plegables con el paso pendiente abierto y las
 * acciones que admite su estado.
 */
@Component({
  selector: 'vit-incidente-detalle',
  imports: [MatButtonModule, MatIconModule, RouterLink, CargandoComponent, ChipEstadoComponent, GrupoPlegableComponent, SeccionPlegableComponent, ChipPlazoIncidenteComponent],
  templateUrl: './incidente-detalle.page.html',
})
export class IncidenteDetallePage {
  private readonly incidentes = inject(IncidentesCliente);
  private readonly router = inject(Router);
  private readonly ruta = inject(ActivatedRoute);
  private readonly rutaProhibido = inject(CONFIG_AUTH).rutas.prohibido;

  protected readonly mensajes = MENSAJES_DETALLE_INCIDENTE;
  protected readonly incidente = signal<IncidenteDetalle | null>(null);
  protected readonly cargando = signal(true);
  protected readonly errorCarga = signal<string | null>(null);
  protected readonly expandidas = signal<SeccionesExpandidas>(NINGUNA_SECCION_EXPANDIDA);
  protected readonly vista = computed(() => {
    const incidente = this.incidente();
    return incidente ? vistaDe(incidente) : null;
  });

  constructor() {
    this.ruta.paramMap.pipe(takeUntilDestroyed()).subscribe((parametros) => void this.cargar(parametros.get(PARAMETRO_INCIDENTE) ?? ''));
  }

  protected alternar(seccion: SeccionIncidente, expandida: boolean): void {
    this.expandidas.update((expandidas) => ({ ...expandidas, [seccion]: expandida }));
  }

  private async cargar(id: string): Promise<void> {
    this.cargando.set(true);
    this.errorCarga.set(null);
    try {
      this.mostrar(await this.incidentes.consultar(id));
    } catch (error) {
      await this.fallarCarga(error);
    } finally {
      this.cargando.set(false);
    }
  }

  /** Cada carga vuelve a abrir la sección del paso pendiente: tras una acción, el siguiente paso. */
  private mostrar(incidente: IncidenteDetalle): void {
    this.incidente.set(incidente);
    this.expandidas.set(seccionesExpandidasDe(incidente.estado));
  }

  private async fallarCarga(error: unknown): Promise<void> {
    const errorIncidente = aErrorIncidente(error);
    if (errorIncidente.esProhibido) {
      await this.router.navigateByUrl(this.rutaProhibido);
      return;
    }
    this.errorCarga.set(errorIncidente.message);
  }
}
