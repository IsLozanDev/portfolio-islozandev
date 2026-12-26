import type { ComponentType } from '@angular/cdk/portal';
import { HttpStatusCode } from '@angular/common/http';
import { Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { abrirDescarga, ArchivosCliente } from '@vitrina/plataforma/archivos-ui';
import { CONFIG_AUTH, SiPermisoDirective } from '@vitrina/shared/auth';
import { AccionSensibleService } from '@vitrina/shared/shell';
import {
  AvisosService,
  CargandoComponent,
  ChipEstadoComponent,
  EstadoVacioComponent,
  GrupoPlegableComponent,
  PanelLateralService,
  SeccionFinDirective,
  SeccionPlegableComponent,
  type OpcionesConfirmacion,
} from '@vitrina/shared/ui';
import { ChipPlazoArcoComponent } from '../../components/chip-plazo-arco/chip-plazo-arco.component';
import { PanelDecidirArcoComponent } from '../../components/panel-decidir-arco/panel-decidir-arco.component';
import { PanelProrrogarArcoComponent } from '../../components/panel-prorrogar-arco/panel-prorrogar-arco.component';
import { SeccionCancelacionArcoComponent } from '../../components/seccion-cancelacion-arco/seccion-cancelacion-arco.component';
import { VistaDatosAporteComponent } from '../../components/vista-datos-aporte/vista-datos-aporte.component';
import { ETIQUETAS_CANAL_ARCO, ETIQUETAS_DECISION_ARCO, ETIQUETAS_DERECHO_ARCO, ETIQUETAS_TIPO_DOCUMENTO, type DerechoArco } from '../../models/derechos-arco';
import { aErrorArco, type ErrorArco } from '../../models/error-arco';
import { etiquetaDeAportante, ETIQUETAS_ESTADO_APORTE, ETIQUETAS_ESTADO_ARCO, TONOS_ESTADO_APORTE, TONOS_ESTADO_ARCO } from '../../models/estados-arco';
import {
  MENSAJE_SOLICITUD_CAMBIADA,
  MENSAJES_ACCIONES_ARCO,
  MENSAJES_CANCELACION_ARCO,
  MENSAJES_DETALLE_ARCO,
  SIN_DATO,
  textoAlerta,
  textoConfirmarInicio,
  textoIntentos,
  textoPlazoDiasHabiles,
  textoProrrogaEl,
  textoRespuestaPorCorreo,
  textoSistemasConError,
  textoVenceEl,
} from '../../models/mensajes-arco';
import { PERMISOS_ARCO_UI } from '../../models/permisos-arco';
import type { DatosPanelArco, ResultadoPanelArco } from '../../models/resultado-panel-arco';
import type { AporteArco, SolicitudArcoDetalle } from '../../models/solicitud-arco';
import { ArcoCliente } from '../../services/arco.cliente';
import { accionesDe, type ModoCancelacion } from '../../utils/acciones-arco';
import { confirmacionCancelacion } from '../../utils/confirmacion-cancelacion';
import { formatearDia, formatearFechaHora } from '../../utils/formato-arco';
import { ejecutoresEnError, esCancelacionProcedente } from '../../utils/resumen-cancelacion';
import { resumenesDe, seccionPendiente } from '../../utils/secciones-detalle';

const PARAMETRO_ID = 'id';
/** El ACCESO no se ejecuta en los sistemas y es el único derecho con compilado (spec 65). */
const DERECHO_ACCESO: DerechoArco = 'ACCESO';
/** Ficha de la persona, relativa al detalle (`arco/:id`) dentro de la ruta que monta la lib. */
const RUTA_PERSONAS = '../../personas';

type PasoArco = (solicitud: SolicitudArcoDetalle) => Promise<SolicitudArcoDetalle>;
type ComponentePanelArco = PanelDecidirArcoComponent | PanelProrrogarArcoComponent;

/** Detalle de una solicitud ARCO (spec 67, pantalla tipo «detalle»): secciones plegables con el paso pendiente abierto. */
@Component({
  selector: 'vit-arco-detalle',
  imports: [
    MatButtonModule,
    MatIconModule,
    RouterLink,
    CargandoComponent,
    ChipEstadoComponent,
    ChipPlazoArcoComponent,
    EstadoVacioComponent,
    GrupoPlegableComponent,
    SeccionCancelacionArcoComponent,
    SeccionFinDirective,
    SeccionPlegableComponent,
    SiPermisoDirective,
    VistaDatosAporteComponent,
  ],
  templateUrl: './arco-detalle.page.html',
})
export class ArcoDetallePage {
  private readonly arco = inject(ArcoCliente);
  private readonly archivos = inject(ArchivosCliente);
  private readonly router = inject(Router);
  private readonly ruta = inject(ActivatedRoute);
  private readonly rutaProhibido = inject(CONFIG_AUTH).rutas?.prohibido;
  private readonly avisos = inject(AvisosService);
  private readonly accionSensible = inject(AccionSensibleService);
  private readonly panelLateral = inject(PanelLateralService);
  private readonly destruccion = inject(DestroyRef);

  protected readonly mensajes = MENSAJES_DETALLE_ARCO;
  protected readonly textosAcciones = MENSAJES_ACCIONES_ARCO;
  protected readonly textosCancelacion = MENSAJES_CANCELACION_ARCO;
  protected readonly permisos = PERMISOS_ARCO_UI;
  protected readonly sinDato = SIN_DATO;
  protected readonly etiquetasDerecho = ETIQUETAS_DERECHO_ARCO;
  protected readonly etiquetasCanal = ETIQUETAS_CANAL_ARCO;
  protected readonly etiquetasDecision = ETIQUETAS_DECISION_ARCO;
  protected readonly etiquetasTipoDocumento = ETIQUETAS_TIPO_DOCUMENTO;
  protected readonly etiquetasEstado = ETIQUETAS_ESTADO_ARCO;
  protected readonly tonosEstado = TONOS_ESTADO_ARCO;
  protected readonly etiquetasEstadoAporte = ETIQUETAS_ESTADO_APORTE;
  protected readonly tonosEstadoAporte = TONOS_ESTADO_APORTE;
  protected readonly etiquetaDeAportante = etiquetaDeAportante;
  protected readonly formatearDia = formatearDia;
  protected readonly formatearFechaHora = formatearFechaHora;
  protected readonly textoPlazo = textoPlazoDiasHabiles;
  protected readonly textoIntentos = textoIntentos;
  protected readonly rutaPersonas = RUTA_PERSONAS;

  private readonly id = this.ruta.snapshot.paramMap.get(PARAMETRO_ID) ?? '';
  /** Iniciar la atención y reintentar los aportes son el mismo `POST /atencion`. */
  private readonly pedirAportes: PasoArco = (actual) => this.arco.iniciarAtencion(actual.id, actual.version);
  protected readonly solicitud = signal<SolicitudArcoDetalle | null>(null);
  protected readonly cargando = signal(true);
  protected readonly noExiste = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly errorDescarga = signal<string | null>(null);
  protected readonly descargando = signal<string | null>(null);
  /** Un paso a la vez: los botones se deshabilitan mientras la API responde. */
  protected readonly enCurso = signal(false);
  protected readonly acciones = computed(() => {
    const solicitud = this.solicitud();
    return solicitud ? accionesDe(solicitud) : null;
  });

  protected readonly seccionAbierta = computed(() => {
    const solicitud = this.solicitud();
    return solicitud ? seccionPendiente(solicitud) : null;
  });
  protected readonly resumenes = computed(() => {
    const solicitud = this.solicitud();
    return solicitud ? resumenesDe(solicitud) : null;
  });
  protected readonly alertas = computed(() =>
    (this.solicitud()?.alertas ?? []).map((alerta) => textoAlerta(alerta.umbral, formatearFechaHora(alerta.emitidaEn))),
  );
  /** El ACCESO se responde sin ejecutar nada en los sistemas: no lleva la fila de ejecución. */
  protected readonly conEjecucion = computed(() => {
    const derecho = this.solicitud()?.derecho;
    return derecho !== undefined && derecho !== DERECHO_ACCESO;
  });
  /** Solo una CANCELACION procedente pasa por los sistemas; IMPROCEDENTE y los otros derechos no la muestran. */
  protected readonly conCancelacion = computed(() => {
    const solicitud = this.solicitud();
    return solicitud !== null && esCancelacionProcedente(solicitud);
  });
  protected readonly prorroga = computed(() => {
    const solicitud = this.solicitud();
    if (!solicitud?.prorrogaJustificacion) return null;
    return textoProrrogaEl(formatearFechaHora(solicitud.prorrogadaEn), solicitud.prorrogaJustificacion);
  });

  constructor() {
    void this.cargar();
  }

  protected resumenDeAporte(aporte: AporteArco): string {
    return `${formatearFechaHora(aporte.aportadoEn)} · ${textoIntentos(aporte.intentos)}`;
  }

  /** ARC firma la URL y audita la descarga (spec 36): documento de identidad y compilado. */
  protected async descargar(archivoId: string): Promise<void> {
    if (this.descargando()) return;
    this.descargando.set(archivoId);
    this.errorDescarga.set(null);
    try {
      const { url } = await this.archivos.urlDescarga(archivoId);
      abrirDescarga(url);
    } catch (error) {
      this.errorDescarga.set(aErrorArco(error).message);
    } finally {
      this.descargando.set(null);
    }
  }

  protected iniciarAtencion(solicitud: SolicitudArcoDetalle): Promise<void> {
    const confirmacion = { titulo: textoConfirmarInicio(solicitud.numero), texto: MENSAJES_ACCIONES_ARCO.textoIniciarAtencion, textoConfirmar: MENSAJES_ACCIONES_ARCO.iniciarAtencion };
    return this.ejecutarPaso(confirmacion, this.pedirAportes, MENSAJES_ACCIONES_ARCO.atencionIniciada);
  }

  /** El mismo `POST /atencion`: la API vuelve a pedir solo los aportes pendientes o con error. */
  protected reintentarAportes(): Promise<void> {
    const confirmacion = { titulo: MENSAJES_ACCIONES_ARCO.confirmarReintento, texto: MENSAJES_ACCIONES_ARCO.textoReintento, textoConfirmar: MENSAJES_ACCIONES_ARCO.reintentarAportes };
    return this.ejecutarPaso(confirmacion, this.pedirAportes, MENSAJES_ACCIONES_ARCO.aportesReintentados);
  }

  protected marcarEjecutada(): Promise<void> {
    const confirmacion = { titulo: MENSAJES_ACCIONES_ARCO.confirmarEjecucion, texto: MENSAJES_ACCIONES_ARCO.textoEjecucion, textoConfirmar: MENSAJES_ACCIONES_ARCO.marcarEjecutada };
    return this.ejecutarPaso(confirmacion, (actual) => this.arco.marcarEjecutada(actual.id, actual.version), MENSAJES_ACCIONES_ARCO.ejecucionMarcada);
  }

  /** MFA reciente antes de confirmar, como las demás acciones sensibles; un 401 MFA_REQUERIDA lo atiende el `authInterceptor`. */
  protected async ejecutarCancelacion(solicitud: SolicitudArcoDetalle, modo: ModoCancelacion): Promise<void> {
    if (this.enCurso() || !(await this.accionSensible.exigirMfa())) return;
    const { confirmado } = await this.avisos.confirmarDestructiva(confirmacionCancelacion(solicitud.numero, modo));
    if (!confirmado) return;

    this.enCurso.set(true);
    this.error.set(null);
    try {
      const ejecutada = await this.arco.ejecutarCancelacion(solicitud.id, solicitud.version);
      this.solicitud.set(ejecutada);
      await this.avisarResultadoCancelacion(ejecutada);
    } catch (error) {
      await this.mostrarErrorDePaso(aErrorArco(error));
    } finally {
      this.enCurso.set(false);
    }
  }

  private async avisarResultadoCancelacion({ cancelacion }: SolicitudArcoDetalle): Promise<void> {
    const conError = ejecutoresEnError(cancelacion);
    if (conError > 0) await this.avisos.advertencia(textoSistemasConError(conError));
    else this.avisos.toast('exito', MENSAJES_CANCELACION_ARCO.ejecutada);
  }

  /** Sin correo del titular, la respuesta y el compilado se entregan a mano: se avisa antes. */
  protected responder(solicitud: SolicitudArcoDetalle): Promise<void> {
    const correo = solicitud.titular.correo;
    const confirmacion = {
      titulo: MENSAJES_ACCIONES_ARCO.confirmarRespuesta,
      texto: correo ? textoRespuestaPorCorreo(correo) : this.avisoSinCorreo(solicitud.derecho),
      textoConfirmar: MENSAJES_ACCIONES_ARCO.responder,
    };
    return this.ejecutarPaso(confirmacion, (actual) => this.arco.responder(actual.id, actual.version), MENSAJES_ACCIONES_ARCO.respuestaEnviada);
  }

  protected abrirDecidir(solicitud: SolicitudArcoDetalle): void {
    this.abrirPanel(PanelDecidirArcoComponent, solicitud, () => this.avisos.toast('exito', MENSAJES_ACCIONES_ARCO.decisionRegistrada));
  }

  /** El vencimiento nuevo lo calcula la API con los días hábiles del tenant: se muestra al volver. */
  protected abrirProrrogar(solicitud: SolicitudArcoDetalle): void {
    this.abrirPanel(PanelProrrogarArcoComponent, solicitud, (prorrogada) =>
      this.avisos.exito(MENSAJES_ACCIONES_ARCO.plazoProrrogado, textoVenceEl(formatearDia(prorrogada.venceEn))),
    );
  }

  /** Solo el ACCESO lleva compilado (spec 65). */
  private avisoSinCorreo(derecho: DerechoArco): string {
    return derecho === DERECHO_ACCESO ? MENSAJES_ACCIONES_ARCO.sinCorreoRespuestaConCompilado : MENSAJES_ACCIONES_ARCO.sinCorreoRespuesta;
  }

  private abrirPanel(panel: ComponentType<ComponentePanelArco>, solicitud: SolicitudArcoDetalle, alTerminar: (actualizada: SolicitudArcoDetalle) => unknown): void {
    this.panelLateral
      .abrir<ComponentePanelArco, DatosPanelArco, ResultadoPanelArco>(panel, { datos: { solicitud } })
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destruccion))
      .subscribe((resultado) => {
        if (resultado?.tipo === 'hecho') {
          this.solicitud.set(resultado.solicitud);
          void alTerminar(resultado.solicitud);
        } else if (resultado?.tipo === 'error') {
          void this.mostrarErrorDePaso(resultado.error);
        }
      });
  }

  private async ejecutarPaso(confirmacion: OpcionesConfirmacion, paso: PasoArco, textoExito: string): Promise<void> {
    const solicitud = this.solicitud();
    if (!solicitud || this.enCurso()) return;
    if (!(await this.avisos.confirmar(confirmacion))) return;

    this.enCurso.set(true);
    this.error.set(null);
    try {
      this.solicitud.set(await paso(solicitud));
      this.avisos.toast('exito', textoExito);
    } catch (error) {
      await this.mostrarErrorDePaso(aErrorArco(error));
    } finally {
      this.enCurso.set(false);
    }
  }

  /** TR-RNF-008: si otro usuario la movió, se avisa y se trae la versión actual. */
  private async mostrarErrorDePaso(error: ErrorArco): Promise<void> {
    if (error.esSolicitudCambiada) {
      await this.avisos.advertencia(MENSAJE_SOLICITUD_CAMBIADA);
      await this.cargar();
      return;
    }
    if (error.esProhibido && this.rutaProhibido) {
      await this.router.navigateByUrl(this.rutaProhibido);
      return;
    }
    this.error.set(error.message);
  }

  private async cargar(): Promise<void> {
    this.cargando.set(true);
    this.error.set(null);
    try {
      this.solicitud.set(await this.arco.consultar(this.id));
    } catch (error) {
      await this.mostrarErrorDeCarga(error);
    } finally {
      this.cargando.set(false);
    }
  }

  private async mostrarErrorDeCarga(error: unknown): Promise<void> {
    const errorArco = aErrorArco(error);
    if (errorArco.esProhibido && this.rutaProhibido) {
      await this.router.navigateByUrl(this.rutaProhibido);
      return;
    }
    if (errorArco.estado === HttpStatusCode.NotFound) this.noExiste.set(true);
    else this.error.set(errorArco.message);
  }
}
