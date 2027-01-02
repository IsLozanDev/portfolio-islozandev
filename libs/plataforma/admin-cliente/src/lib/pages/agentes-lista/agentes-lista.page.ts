import { BreakpointObserver, Breakpoints } from '@angular/cdk/layout';
import { Component, computed, DestroyRef, DOCUMENT, effect, inject, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { SesionService } from '@vitrina/shared/auth';
import {
  AccionesFilaDirective,
  AvisosService,
  EstadoVacioComponent,
  filasDePagina,
  PanelLateralService,
  TablaComponent,
  TAMANO_PAGINA_POR_DEFECTO,
  type CambioPagina,
  type ColumnaTabla,
  type TonoEstado,
} from '@vitrina/shared/ui';
import { map } from 'rxjs';
import { CodigoActivacionComponent, type DatosCodigoActivacion } from '../../components/codigo-activacion/codigo-activacion.component';
import type { Agente } from '../../models/agente';
import { aErrorAdmin } from '../../models/error-admin';
import { COLUMNAS_AGENTES, ETIQUETAS_ESTADO_AGENTE, MENSAJES_AGENTES } from '../../models/mensajes-agentes';
import { TONOS_AGENTE } from '../../models/tonos-agente';
import { AgentesCliente } from '../../services/agentes.cliente';
import { agenteEnroladoCon, segundosRestantes, type CodigoAbierto } from '../../utils/codigo-abierto';
import { formatearFechaHora } from '../../utils/formato';

export const ACTUALIZAR_CADA_MS = 15_000;
const PRIMERA_PAGINA: CambioPagina = { indice: 0, tamano: TAMANO_PAGINA_POR_DEFECTO };

interface FilaAgente {
  id: string;
  equipo: string;
  estado: string;
  tonoEstado: TonoEstado;
  sistema: string;
  version: string;
  ultimaConexion: string;
  ultimaConexionMs: number;
  revocable: boolean;
}

const COLUMNAS: ColumnaTabla<FilaAgente>[] = [
  { clave: 'equipo', titulo: COLUMNAS_AGENTES.equipo, movil: 'titulo' },
  { clave: 'estado', titulo: COLUMNAS_AGENTES.estado, movil: 'estado', tono: (fila) => fila.tonoEstado },
  { clave: 'sistema', titulo: COLUMNAS_AGENTES.sistema },
  { clave: 'version', titulo: COLUMNAS_AGENTES.version },
  { clave: 'ultimaConexion', titulo: COLUMNAS_AGENTES.ultimaConexion, movil: 'detalle', valorOrden: (fila) => fila.ultimaConexionMs },
];

/** Agentes locales de la sucursal activa, con su estado al día mientras la pestaña se ve (spec 132). La ruta exige aal2. */
@Component({
  selector: 'vit-agentes-lista',
  imports: [MatButtonModule, MatIconModule, AccionesFilaDirective, EstadoVacioComponent, TablaComponent],
  templateUrl: './agentes-lista.page.html',
})
export class AgentesListaPage {
  private readonly sesion = inject(SesionService);
  private readonly agentesCliente = inject(AgentesCliente);
  private readonly avisos = inject(AvisosService);
  private readonly panel = inject(PanelLateralService);
  private readonly documento = inject(DOCUMENT);

  protected readonly mensajes = MENSAJES_AGENTES;
  protected readonly columnas = COLUMNAS;
  /** En celular «Revocar» queda solo con su ícono. */
  protected readonly esMovil = toSignal(
    inject(BreakpointObserver)
      .observe(Breakpoints.XSmall)
      .pipe(map((estado) => estado.matches)),
    { initialValue: false },
  );

  private readonly sucursalId = computed(() => this.sesion.contexto()?.sucursalActual ?? null);
  private readonly sucursalNombre = computed(() => this.sesion.contexto()?.sucursales?.find((sucursal) => sucursal.id === this.sucursalId())?.nombre ?? '');
  protected readonly subtitulo = computed(() => MENSAJES_AGENTES.subtitulo(this.sucursalNombre()));

  private readonly agentes = signal<readonly Agente[]>([]);
  private readonly codigoAbierto = signal<CodigoAbierto | null>(null);
  /** Sin la lista no se sabe qué equipos ya estaban, y uno viejo parecería recién enrolado. */
  protected readonly listaRecibida = signal(false);
  protected readonly cargando = signal(true);
  protected readonly procesando = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly paginaActual = signal<CambioPagina>(PRIMERA_PAGINA);

  protected readonly filas = computed(() => this.agentes().map(filaDe));
  protected readonly filasVisibles = computed(() => filasDePagina(this.filas(), this.paginaActual()));
  protected readonly sinAgentes = computed(() => !this.cargando() && !this.error() && this.agentes().length === 0);

  /** Solo se pinta la respuesta de la última consulta: al cambiar de sucursal no llega la lista de la anterior. */
  private consultaActual = 0;
  private consultaEnCurso = false;

  constructor() {
    effect(() => {
      this.sucursalId();
      untracked(() => this.empezarDeNuevo());
    });
    this.actualizarMientrasSeVe();
  }

  protected paginar(cambio: CambioPagina): void {
    this.paginaActual.set(cambio);
  }

  protected async generarCodigo(): Promise<void> {
    const sucursalId = this.sucursalId();
    if (!sucursalId || !this.listaRecibida()) return;
    if (this.hayCodigoSinUsar(sucursalId) && !(await this.confirmarAnular())) return;

    const datos: DatosCodigoActivacion = {
      sucursal: { id: sucursalId, nombre: this.sucursalNombre() },
      agentes: this.agentes.asReadonly(),
      alGenerar: (codigo) => this.codigoAbierto.set(codigo),
    };
    this.panel.abrir(CodigoActivacionComponent, { datos });
  }

  protected async revocar({ id, equipo }: FilaAgente): Promise<void> {
    if (this.procesando()) return;
    const { confirmado } = await this.avisos.confirmarDestructiva({
      titulo: MENSAJES_AGENTES.tituloRevocar(equipo),
      texto: MENSAJES_AGENTES.textoRevocar,
      textoConfirmar: MENSAJES_AGENTES.revocar,
    });
    if (!confirmado) return;

    this.procesando.set(true);
    try {
      await this.agentesCliente.revocar(id);
      this.avisos.toast('exito', MENSAJES_AGENTES.revocado(equipo));
    } catch (error) {
      this.avisos.toast('error', aErrorAdmin(error).message);
    } finally {
      this.procesando.set(false);
    }
    await this.actualizar();
  }

  private empezarDeNuevo(): void {
    this.agentes.set([]);
    this.paginaActual.set(PRIMERA_PAGINA);
    this.listaRecibida.set(false);
    this.cargando.set(true);
    void this.actualizar();
  }

  /** Sin limpiar la tabla: la lista anterior se ve hasta que llega la nueva. */
  private async actualizar(): Promise<void> {
    const consulta = ++this.consultaActual;
    this.consultaEnCurso = true;
    try {
      const agentes = await this.agentesCliente.listar();
      if (consulta !== this.consultaActual) return;
      this.agentes.set(agentes);
      this.listaRecibida.set(true);
      this.error.set(null);
    } catch (error) {
      if (consulta === this.consultaActual) this.error.set(aErrorAdmin(error).message);
    } finally {
      if (consulta === this.consultaActual) {
        this.cargando.set(false);
        this.consultaEnCurso = false;
      }
    }
  }

  private actualizarMientrasSeVe(): void {
    const actualizarSiSeVe = () => {
      // Con una API lenta, pedir otra descartaría siempre la que está por llegar.
      if (this.documento.visibilityState === 'visible' && !this.consultaEnCurso) void this.actualizar();
    };
    const temporizador = setInterval(actualizarSiSeVe, ACTUALIZAR_CADA_MS);
    this.documento.addEventListener('visibilitychange', actualizarSiSeVe);
    inject(DestroyRef).onDestroy(() => {
      clearInterval(temporizador);
      this.documento.removeEventListener('visibilitychange', actualizarSiSeVe);
    });
  }

  private hayCodigoSinUsar(sucursalId: string): boolean {
    const codigo = this.codigoAbierto();
    return codigo?.sucursalId === sucursalId && segundosRestantes(codigo, new Date()) > 0 && !agenteEnroladoCon(codigo, this.agentes());
  }

  private confirmarAnular(): Promise<boolean> {
    return this.avisos.confirmar({ titulo: MENSAJES_AGENTES.tituloAnular, texto: MENSAJES_AGENTES.textoAnular, textoConfirmar: MENSAJES_AGENTES.confirmarAnular });
  }
}

function filaDe(agente: Agente): FilaAgente {
  const { ultimaConexionEn } = agente;
  return {
    id: agente.id,
    equipo: agente.nombreEquipo,
    estado: ETIQUETAS_ESTADO_AGENTE[agente.estado],
    tonoEstado: TONOS_AGENTE[agente.estado],
    sistema: agente.sistemaOperativo,
    version: agente.versionAgente,
    ultimaConexion: ultimaConexionEn ? formatearFechaHora(ultimaConexionEn) : MENSAJES_AGENTES.nuncaConectado,
    ultimaConexionMs: ultimaConexionEn?.getTime() ?? 0,
    revocable: agente.estado !== 'REVOCADO',
  };
}
