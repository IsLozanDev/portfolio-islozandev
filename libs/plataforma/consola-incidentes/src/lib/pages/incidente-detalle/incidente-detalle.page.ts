import { Component, computed, DOCUMENT, inject, signal, type Type } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { CONFIG_AUTH } from '@vitrina/shared/auth';
import {
  AvisosService,
  CargandoComponent,
  ChipEstadoComponent,
  descargarArchivo,
  GrupoPlegableComponent,
  PanelLateralService,
  SeccionPlegableComponent,
} from '@vitrina/shared/ui';
import { firstValueFrom } from 'rxjs';
import { ChipPlazoIncidenteComponent } from '../../components/chip-plazo-incidente/chip-plazo-incidente.component';
import { PanelConfirmarIncidenteComponent } from '../../components/panel-confirmar-incidente/panel-confirmar-incidente.component';
import { PanelDescartarIncidenteComponent } from '../../components/panel-descartar-incidente/panel-descartar-incidente.component';
import { PanelMedidasIncidenteComponent } from '../../components/panel-medidas-incidente/panel-medidas-incidente.component';
import { PanelNotificacionAnpdComponent } from '../../components/panel-notificacion-anpd/panel-notificacion-anpd.component';
import type { DatosPanelIncidente } from '../../models/datos-panel';
import { aErrorIncidente, type ErrorIncidente } from '../../models/error-incidente';
import type { IncidenteDetalle } from '../../models/incidente';
import { MENSAJE_CONFLICTO_INCIDENTE, MENSAJES_ACCIONES_INCIDENTE, MENSAJES_DETALLE_INCIDENTE } from '../../models/mensajes-incidentes';
import { IncidentesCliente } from '../../services/incidentes.cliente';
import type { ResultadoPanelIncidente } from '../../utils/envio-de-panel';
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
  private readonly panelLateral = inject(PanelLateralService);
  private readonly avisos = inject(AvisosService);
  private readonly documento = inject(DOCUMENT);

  protected readonly mensajes = MENSAJES_DETALLE_INCIDENTE;
  protected readonly incidente = signal<IncidenteDetalle | null>(null);
  protected readonly cargando = signal(true);
  protected readonly errorCarga = signal<string | null>(null);
  /** Cierre o descarga en vuelo: las acciones quedan deshabilitadas. */
  protected readonly ocupado = signal(false);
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

  protected confirmar(): Promise<void> {
    return this.abrirPanel(PanelConfirmarIncidenteComponent);
  }

  protected descartar(): Promise<void> {
    return this.abrirPanel(PanelDescartarIncidenteComponent);
  }

  protected actualizarMedidas(): Promise<void> {
    return this.abrirPanel(PanelMedidasIncidenteComponent);
  }

  protected notificarAnpd(): Promise<void> {
    return this.abrirPanel(PanelNotificacionAnpdComponent);
  }

  /** Pide confirmación (TR-RNF-021): un cerrado ya no admite cambios. */
  protected async cerrar(): Promise<void> {
    const incidente = this.incidente();
    if (!incidente || this.ocupado()) return;
    const mensajes = MENSAJES_ACCIONES_INCIDENTE;
    if (!(await this.avisos.confirmar({ titulo: mensajes.confirmarCierre, texto: mensajes.textoConfirmarCierre, textoConfirmar: MENSAJES_DETALLE_INCIDENTE.cerrar }))) return;
    await this.mientrasOcupado(async () => {
      try {
        await this.incidentes.cerrar(incidente.id);
        await this.cargar(incidente.id);
      } catch (error) {
        await this.tratarErrorDeAccion(aErrorIncidente(error), incidente.id, mensajes.noSePudoCerrar);
      }
    });
  }

  protected async descargarInforme(): Promise<void> {
    const incidente = this.incidente();
    if (!incidente || this.ocupado()) return;
    await this.mientrasOcupado(async () => {
      try {
        const { archivo, nombre } = await this.incidentes.descargarInforme(incidente.id, incidente.codigo);
        descargarArchivo(this.documento, archivo, nombre);
      } catch (error) {
        await this.avisos.error(MENSAJES_ACCIONES_INCIDENTE.noSePudoDescargar, aErrorIncidente(error).message);
      }
    });
  }

  private async abrirPanel(panel: Type<unknown>): Promise<void> {
    const incidente = this.incidente();
    if (!incidente) return;
    const referencia = this.panelLateral.abrir<unknown, DatosPanelIncidente, ResultadoPanelIncidente>(panel, { datos: { incidente } });
    const resultado = await firstValueFrom(referencia.afterClosed());
    if (resultado) await this.tratarResultado(resultado, incidente.id);
  }

  /** Tras guardar se vuelve a pedir el detalle: la respuesta de la acción no trae razón social ni RUC. */
  private async tratarResultado(resultado: ResultadoPanelIncidente, id: string): Promise<void> {
    if (resultado.tipo === 'prohibido') return void (await this.router.navigateByUrl(this.rutaProhibido));
    if (resultado.tipo === 'conflicto') await this.avisos.advertencia(MENSAJES_ACCIONES_INCIDENTE.conflicto, MENSAJE_CONFLICTO_INCIDENTE);
    await this.cargar(id);
  }

  private async tratarErrorDeAccion(error: ErrorIncidente, id: string, titulo: string): Promise<void> {
    if (error.esProhibido) return this.tratarResultado({ tipo: 'prohibido' }, id);
    if (error.esConflicto) return this.tratarResultado({ tipo: 'conflicto' }, id);
    await this.avisos.error(titulo, error.message);
  }

  private async mientrasOcupado(trabajo: () => Promise<void>): Promise<void> {
    this.ocupado.set(true);
    try {
      await trabajo();
    } finally {
      this.ocupado.set(false);
    }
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
