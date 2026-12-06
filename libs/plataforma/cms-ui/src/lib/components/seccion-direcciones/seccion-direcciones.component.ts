import { Component, computed, inject, input, output, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { AvisosService, ChipEstadoComponent, EstadoVacioComponent, PanelLateralService, type TonoEstado } from '@vitrina/shared/ui';
import { firstValueFrom } from 'rxjs';
import { aErrorCms } from '../../models/error-cms';
import { ESTADOS_VERIFICABLES, ETIQUETAS_ESTADO_DOMINIO, TONOS_ESTADO_DOMINIO, type EstadoDominioVigente } from '../../models/estado-dominio';
import { CODIGOS_ERROR_CMS, MENSAJES_DIRECCIONES } from '../../models/mensajes-sitio';
import { dominioBaseDe, dominioPropioDe, subdominioDe, type DominioSitio, type Sitio } from '../../models/sitio';
import { SitiosCliente } from '../../services/sitios.cliente';
import { datosDominio } from '../../utils/datos-dominio';
import { BotonCopiarComponent } from '../boton-copiar/boton-copiar.component';
import { PanelDominioPropioComponent, type DatosPanelDominioPropio } from '../panel-dominio-propio/panel-dominio-propio.component';
import { RegistrosDnsComponent } from '../registros-dns/registros-dns.component';

const ESTADO_SUBDOMINIO: EstadoDominioVigente = 'ACTIVO';
/** El dominio cambió por otro lado (el worker u otro usuario): se vuelve a leer el sitio. */
const CODIGOS_QUE_RECARGAN: readonly string[] = [CODIGOS_ERROR_CMS.transicionDominioInvalida, CODIGOS_ERROR_CMS.dominioNoEncontrado];

/** Cuerpo de la sección «Direcciones»: subdominio y dominio propio con sus registros DNS (spec 83b, UI de TR-RF-118). */
@Component({
  selector: 'vit-seccion-direcciones',
  imports: [MatButtonModule, MatIconModule, BotonCopiarComponent, ChipEstadoComponent, EstadoVacioComponent, RegistrosDnsComponent],
  templateUrl: './seccion-direcciones.component.html',
})
export class SeccionDireccionesComponent {
  private readonly sitiosCliente = inject(SitiosCliente);
  private readonly panel = inject(PanelLateralService);
  private readonly avisos = inject(AvisosService);

  readonly sitio = input.required<Sitio>();
  readonly editable = input<boolean>(false);
  /** Tras agregar, verificar o retirar: quien lo usa vuelve a leer el sitio. */
  readonly cambiado = output<void>();

  protected readonly mensajes = MENSAJES_DIRECCIONES;
  protected readonly etiquetaSubdominio = ETIQUETAS_ESTADO_DOMINIO[ESTADO_SUBDOMINIO];
  protected readonly tonoSubdominio = TONOS_ESTADO_DOMINIO[ESTADO_SUBDOMINIO];
  protected readonly ocupado = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly subdominio = computed(() => subdominioDe(this.sitio())?.host ?? this.sitio().subdominio);
  protected readonly propio = computed(() => dominioPropioDe(this.sitio()));
  protected readonly datos = computed(() => {
    const propio = this.propio();
    return propio ? datosDominio(propio) : [];
  });
  protected readonly verificable = computed(() => {
    const estado = this.propio()?.estado;
    return estado !== undefined && ESTADOS_VERIFICABLES.includes(estado);
  });

  /** La API solo devuelve dominios vigentes: nunca `RETIRADO`. */
  protected etiquetaEstado(dominio: DominioSitio): string {
    return ETIQUETAS_ESTADO_DOMINIO[dominio.estado as EstadoDominioVigente];
  }

  protected tonoEstado(dominio: DominioSitio): TonoEstado {
    return TONOS_ESTADO_DOMINIO[dominio.estado as EstadoDominioVigente];
  }

  protected async agregar(): Promise<void> {
    const sitio = this.sitio();
    const datos: DatosPanelDominioPropio = { sitioId: sitio.id, subdominio: this.subdominio(), dominioBase: dominioBaseDe(sitio) };
    const referencia = this.panel.abrir<PanelDominioPropioComponent, DatosPanelDominioPropio, DominioSitio>(PanelDominioPropioComponent, { datos });
    const registrado = await firstValueFrom(referencia.afterClosed());
    if (registrado) this.cambiado.emit();
  }

  protected async verificar(dominio: DominioSitio): Promise<void> {
    await this.ejecutar(() => this.sitiosCliente.verificarDominio(this.sitio().id, dominio.id));
  }

  protected async retirar(dominio: DominioSitio): Promise<void> {
    const confirmacion = await this.avisos.confirmarDestructiva({
      titulo: MENSAJES_DIRECCIONES.tituloRetirar,
      texto: MENSAJES_DIRECCIONES.textoRetirar(dominio.host, this.subdominio()),
      textoConfirmar: MENSAJES_DIRECCIONES.retirar,
    });
    if (!confirmacion.confirmado) return;
    const retirado = await this.ejecutar(() => this.sitiosCliente.retirarDominio(this.sitio().id, dominio.id));
    if (retirado) this.avisos.toast('exito', MENSAJES_DIRECCIONES.dominioRetirado);
  }

  private async ejecutar(accion: () => Promise<unknown>): Promise<boolean> {
    if (this.ocupado()) return false;
    this.ocupado.set(true);
    this.error.set(null);
    try {
      await accion();
      this.cambiado.emit();
      return true;
    } catch (error) {
      const errorCms = aErrorCms(error);
      this.error.set(errorCms.message);
      if (CODIGOS_QUE_RECARGAN.includes(errorCms.codigo)) this.cambiado.emit();
      return false;
    } finally {
      this.ocupado.set(false);
    }
  }
}
