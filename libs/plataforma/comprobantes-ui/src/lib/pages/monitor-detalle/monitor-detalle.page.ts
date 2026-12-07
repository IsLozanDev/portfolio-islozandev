import { Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { ActivatedRoute, Router, RouterLink, type UrlTree } from '@angular/router';
import { SesionService } from '@vitrina/shared/auth';
import { AvisosService, CargandoComponent, ChipEstadoComponent, GrupoPlegableComponent, SeccionPlegableComponent } from '@vitrina/shared/ui';
import { SeccionArchivosComponent } from '../../components/seccion-archivos/seccion-archivos.component';
import { SeccionEnviosComponent } from '../../components/seccion-envios/seccion-envios.component';
import { SeccionRespuestaComponent } from '../../components/seccion-respuesta/seccion-respuesta.component';
import type { DetalleMonitor } from '../../models/comprobante-monitor';
import { aErrorFe, type ErrorFe } from '../../models/error-fe';
import {
  ETIQUETAS_ESTADO_COMPROBANTE,
  ETIQUETAS_MODO_ENVIO,
  ETIQUETAS_TIPO_COMPROBANTE,
  TONOS_ESTADO_COMPROBANTE,
  type EstadoComprobante,
} from '../../models/estado-comprobante';
import { ESTADO_RETORNO_MONITOR } from '../../models/filtro-monitor';
import { CODIGOS_ERROR_MONITOR, MENSAJES_ACCIONES_MONITOR, MENSAJES_DETALLE_MONITOR, MENSAJES_MONITOR } from '../../models/mensajes-monitor';
import { AccionesComprobanteCliente } from '../../services/acciones-comprobante.cliente';
import { MonitorCliente } from '../../services/monitor.cliente';
import { PasoMfaService } from '../../services/paso-mfa.service';
import { MAXIMO_CONSULTAS_REENVIO, SeguimientoReenvioService, type EstadoSeguimientoReenvio } from '../../services/seguimiento-reenvio.service';
import { accionesDisponibles } from '../../utils/acciones-disponibles';
import { formatoDiaCalendario } from '../../utils/fechas';
import { formatoMonto } from '../../utils/monto';
import { resumenArchivos, resumenComprobante, resumenEnvios, resumenRespuesta, seccionExpandida, type SeccionDetalle } from '../../utils/resumenes-monitor';

type SeccionesExpandidas = Readonly<Record<SeccionDetalle, boolean>>;

const PARAMETRO_COMPROBANTE = 'comprobanteId';
const SEPARADOR = ' · ';
/** Los del 55: el motivo se recorta antes de validar. */
const LONGITUD_MINIMA_MOTIVO_BAJA = 5;
const LONGITUD_MAXIMA_MOTIVO_BAJA = 100;
const PRIMERA_CONSULTA = 1;
const ESTADO_RECHAZADO: EstadoComprobante = 'RECHAZADO';
const NINGUNA_EXPANDIDA: SeccionesExpandidas = { comprobante: false, respuesta: false, envios: false, archivos: false };

/** Detalle de un comprobante ante SUNAT en cuatro secciones plegables (spec 58; pantalla tipo «Detalle»). */
@Component({
  selector: 'vit-monitor-detalle',
  imports: [
    MatButtonModule,
    MatIconModule,
    RouterLink,
    CargandoComponent,
    ChipEstadoComponent,
    GrupoPlegableComponent,
    SeccionPlegableComponent,
    SeccionArchivosComponent,
    SeccionEnviosComponent,
    SeccionRespuestaComponent,
  ],
  templateUrl: './monitor-detalle.page.html',
})
export class MonitorDetallePage {
  private readonly monitor = inject(MonitorCliente);
  private readonly router = inject(Router);
  private readonly ruta = inject(ActivatedRoute);
  private readonly sesion = inject(SesionService);
  private readonly avisos = inject(AvisosService);
  private readonly acciones = inject(AccionesComprobanteCliente);
  private readonly seguimientoReenvio = inject(SeguimientoReenvioService);
  private readonly pasoMfa = inject(PasoMfaService);
  private readonly destruccion = inject(DestroyRef);

  protected readonly mensajes = MENSAJES_DETALLE_MONITOR;
  protected readonly mensajesAcciones = MENSAJES_ACCIONES_MONITOR;
  protected readonly maximoConsultas = MAXIMO_CONSULTAS_REENVIO;
  protected readonly vencido = MENSAJES_MONITOR.vencido;
  protected readonly volverA: UrlTree = this.urlDeRetorno();
  private readonly comprobanteId = this.ruta.snapshot.paramMap.get(PARAMETRO_COMPROBANTE) ?? '';

  private readonly detalle = signal<DetalleMonitor | null>(null);
  protected readonly cargando = signal(true);
  protected readonly errorCarga = signal<string | null>(null);
  protected readonly expandidas = signal<SeccionesExpandidas>(NINGUNA_EXPANDIDA);
  /** Reenvío o baja en vuelo: las acciones quedan deshabilitadas. */
  protected readonly ocupado = signal(false);
  /** Consulta en curso tras un reenvío, desde 1; null si no se está siguiendo. */
  protected readonly consultaSeguimiento = signal<number | null>(null);

  /** Todo lo que pinta la página, ya como texto; null mientras no hay detalle. */
  protected readonly vista = computed(() => {
    const detalle = this.detalle();
    return detalle ? this.vistaDe(detalle) : null;
  });

  constructor() {
    void this.cargar();
  }

  protected alternar(seccion: SeccionDetalle, expandida: boolean): void {
    this.expandidas.update((expandidas) => ({ ...expandidas, [seccion]: expandida }));
  }

  protected actualizar(): void {
    void this.cargar();
  }

  /** 202: el envío es asíncrono; se sigue el detalle hasta que cambie de estado (TR-CA-160: un rechazado no llega aquí). */
  protected async reenviar(): Promise<void> {
    const detalle = this.detalle();
    if (!detalle || this.ocupado()) return;
    const confirmado = await this.avisos.confirmar({ titulo: MENSAJES_ACCIONES_MONITOR.confirmarReenvio(detalle.numero), textoConfirmar: this.mensajes.reenviar });
    if (!confirmado) return;
    this.ocupado.set(true);
    try {
      await this.monitor.reenviar(detalle.id);
    } catch (error) {
      await this.avisos.error(MENSAJES_ACCIONES_MONITOR.noSePudoReenviar, aErrorFe(error).message);
      return;
    } finally {
      this.ocupado.set(false);
    }
    this.avisos.toast('exito', MENSAJES_ACCIONES_MONITOR.reenvioEncolado);
    this.seguirReenvio(detalle);
  }

  /** Sin aal2, primero la verificación y vuelta al detalle; luego el motivo y la solicitud. */
  protected async comunicarBaja(): Promise<void> {
    const detalle = this.detalle();
    if (!detalle || this.ocupado()) return;
    if (!this.pasoMfa.vigente()) {
      await this.pasoMfa.verificar();
      return;
    }
    const motivo = await this.pedirMotivoBaja(detalle);
    if (motivo === null) return;
    this.ocupado.set(true);
    try {
      await this.acciones.solicitarBaja(detalle.id, motivo);
    } catch (error) {
      await this.avisarErrorDeBaja(aErrorFe(error));
      return;
    } finally {
      this.ocupado.set(false);
    }
    await this.avisos.exito(MENSAJES_ACCIONES_MONITOR.bajaSolicitada);
    await this.cargar();
  }

  private seguirReenvio(detalle: DetalleMonitor): void {
    this.consultaSeguimiento.set(PRIMERA_CONSULTA);
    this.seguimientoReenvio
      .seguir(detalle.id, detalle.estado)
      .pipe(takeUntilDestroyed(this.destruccion))
      .subscribe({
        next: (seguimiento) => this.alSeguirReenvio(seguimiento),
        error: (error: unknown) => {
          this.consultaSeguimiento.set(null);
          void this.avisos.error(MENSAJES_ACCIONES_MONITOR.noSePudoReenviar, aErrorFe(error).message);
        },
        complete: () => this.consultaSeguimiento.set(null),
      });
  }

  private alSeguirReenvio({ detalle, consulta, agotado }: EstadoSeguimientoReenvio): void {
    this.consultaSeguimiento.set(Math.min(consulta + 1, MAXIMO_CONSULTAS_REENVIO));
    this.mostrar(detalle);
    if (agotado) this.avisos.toast('info', MENSAJES_ACCIONES_MONITOR.sigueEnProceso);
  }

  private async pedirMotivoBaja(detalle: DetalleMonitor): Promise<string | null> {
    const resultado = await this.avisos.confirmarDestructiva({
      titulo: MENSAJES_ACCIONES_MONITOR.confirmarBaja(detalle.numero),
      texto: MENSAJES_ACCIONES_MONITOR.textoBaja(detalle.adquirente.nombre, formatoMonto(detalle.total, detalle.moneda)),
      textoConfirmar: this.mensajes.comunicarBaja,
      pedirMotivo: true,
      longitudMinimaMotivo: LONGITUD_MINIMA_MOTIVO_BAJA,
      longitudMaximaMotivo: LONGITUD_MAXIMA_MOTIVO_BAJA,
    });
    return resultado.confirmado ? (resultado.motivo ?? '').trim() : null;
  }

  /**
   * El aal2 pudo vencer entre la carga del contexto y el clic: el mismo camino que sin MFA. Con el plazo vencido, el
   * aviso remite a la NC 01; el botón «Emitir NC 01» lo suma el 58b.
   */
  private async avisarErrorDeBaja(error: ErrorFe): Promise<void> {
    if (error.codigo === CODIGOS_ERROR_MONITOR.mfaRequerida) {
      await this.pasoMfa.verificar();
      return;
    }
    if (error.codigo === CODIGOS_ERROR_MONITOR.plazoBajaVencido) {
      await this.avisos.advertencia(MENSAJES_ACCIONES_MONITOR.noSePudoComunicarBaja, error.message);
      return;
    }
    await this.avisos.error(MENSAJES_ACCIONES_MONITOR.noSePudoComunicarBaja, error.message);
  }

  private async cargar(): Promise<void> {
    this.cargando.set(true);
    this.errorCarga.set(null);
    try {
      this.mostrar(await this.monitor.detalle(this.comprobanteId));
    } catch (error) {
      this.errorCarga.set(aErrorFe(error).message);
    } finally {
      this.cargando.set(false);
    }
  }

  /** Al cambiar de estado (o en la primera carga) se expande la sección que corresponde; si no, se respeta la del usuario. */
  private mostrar(detalle: DetalleMonitor): void {
    const estadoAnterior = this.detalle()?.estado;
    this.detalle.set(detalle);
    if (estadoAnterior !== detalle.estado) this.expandidas.set({ ...NINGUNA_EXPANDIDA, [seccionExpandida(detalle.estado)]: true });
  }

  private vistaDe(detalle: DetalleMonitor) {
    const sucursal = this.nombreDeSucursal(detalle.sucursalId);
    const fechaEmision = formatoDiaCalendario(detalle.fechaEmision);
    const acciones = accionesDisponibles(detalle, (permiso) => this.sesion.tiene(permiso));
    return {
      detalle,
      estado: ETIQUETAS_ESTADO_COMPROBANTE[detalle.estado],
      tono: TONOS_ESTADO_COMPROBANTE[detalle.estado],
      rechazado: detalle.estado === ESTADO_RECHAZADO,
      acciones,
      subtitulo: [ETIQUETAS_TIPO_COMPROBANTE[detalle.tipo], `${this.mensajes.emitidaEl} ${fechaEmision}`, sucursal].join(SEPARADOR),
      datos: {
        fechaEmision,
        sucursal,
        adquirente: detalle.adquirente.nombre,
        documento: `${detalle.adquirente.tipoDocumento} ${detalle.adquirente.numero}`,
        total: formatoMonto(detalle.total, detalle.moneda),
        modoEnvio: ETIQUETAS_MODO_ENVIO[detalle.modoEnvio],
      },
      resumenes: {
        comprobante: resumenComprobante(detalle),
        respuesta: resumenRespuesta(detalle),
        envios: resumenEnvios(detalle),
        archivos: resumenArchivos(detalle, acciones.descargarPdf),
      },
    };
  }

  private nombreDeSucursal(sucursalId: string): string {
    const sucursal = this.sesion.contexto()?.sucursales.find((accesible) => accesible.id === sucursalId);
    return sucursal ? `${sucursal.codigo} · ${sucursal.nombre}` : this.mensajes.sinDato;
  }

  /** Solo se acepta una URL de la propia lista: el `state` de la navegación no se usa para ir a otro lado. */
  private urlDeRetorno(): UrlTree {
    const lista = this.router.createUrlTree(['..'], { relativeTo: this.ruta });
    const retorno: unknown = this.router.currentNavigation()?.extras.state?.[ESTADO_RETORNO_MONITOR];
    if (typeof retorno !== 'string') return lista;
    const destino = this.router.parseUrl(retorno);
    const rutaDestino = this.router.serializeUrl(destino).split('?')[0];
    return rutaDestino === this.router.serializeUrl(lista) ? destino : lista;
  }
}
