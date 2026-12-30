import { DestroyRef, DOCUMENT, effect, inject, Injectable, untracked } from '@angular/core';
import { Router } from '@angular/router';
import { CONFIG_AUTH } from '../config/config';
import { SesionService } from './sesion.service';
import { opcionesCookie } from './supabase.cliente';

/** La escribe también SazónPOS, desde su propio repo. */
export const COOKIE_ULTIMA_ACTIVIDAD = 'vitrina-ultima-actividad';
const EVENTOS_DE_ACTIVIDAD = ['pointerdown', 'keydown'] as const;
const EVENTO_VISIBILIDAD = 'visibilitychange';
const MS_POR_MINUTO = 60_000;
const MS_ENTRE_REVISIONES = MS_POR_MINUTO;
const MS_ENTRE_ESCRITURAS = 30_000;
const PARAMETRO_MOTIVO = 'motivo';
const MOTIVO_INACTIVIDAD = 'inactividad';

/**
 * Cierra la sesión tras `inactividadMinutos` sin actividad en ninguna app (TR-RNF-014).
 * La última actividad va en una cookie, como la sesión: `localStorage` no llega a las apps de otro origen.
 */
@Injectable({ providedIn: 'root' })
export class InactividadService {
  private readonly sesion = inject(SesionService);
  private readonly router = inject(Router);
  private readonly documento = inject(DOCUMENT);
  private readonly config = inject(CONFIG_AUTH);

  private temporizador: ReturnType<typeof setInterval> | null = null;
  private oyentes: AbortController | null = null;
  private ultimaActividadLocal = 0;
  private ultimaEscritura = 0;

  constructor() {
    effect(() => {
      const autenticado = this.sesion.autenticado();
      untracked(() => (autenticado ? this.vigilar() : this.detener()));
    });
    inject(DestroyRef).onDestroy(() => this.detener());
  }

  private vigilar(): void {
    if (this.temporizador) return;
    this.registrarActividad(true);
    this.oyentes = new AbortController();
    const opciones = { passive: true, signal: this.oyentes.signal };
    EVENTOS_DE_ACTIVIDAD.forEach((evento) => this.documento.addEventListener(evento, () => this.registrarActividad(), opciones));
    this.documento.addEventListener(EVENTO_VISIBILIDAD, () => this.alCambiarVisibilidad(), opciones);
    this.temporizador = setInterval(() => this.revisar(), MS_ENTRE_REVISIONES);
  }

  private detener(): void {
    if (this.temporizador) clearInterval(this.temporizador);
    this.temporizador = null;
    this.oyentes?.abort();
    this.oyentes = null;
  }

  /** Al volver a la pestaña se revisa primero: el temporizador pudo estar congelado en segundo plano. */
  private alCambiarVisibilidad(): void {
    if (this.documento.visibilityState !== 'visible') return;
    if (this.revisar()) return;
    this.registrarActividad();
  }

  private registrarActividad(forzar = false): void {
    const ahora = Date.now();
    this.ultimaActividadLocal = ahora;
    if (!forzar && ahora - this.ultimaEscritura < MS_ENTRE_ESCRITURAS) return;
    this.ultimaEscritura = ahora;
    this.compartirActividad(ahora);
  }

  private compartirActividad(momento: number): void {
    try {
      this.documento.cookie = cookieDeUltimaActividad(momento, this.documento.location.protocol, this.config.dominioCookie);
    } catch {
      // Con las cookies bloqueadas la vigilancia sigue con la actividad de esta pestaña.
    }
  }

  /** Devuelve `true` si cerró la sesión. */
  private revisar(): boolean {
    const ultimaActividad = Math.max(this.ultimaActividadLocal, leerUltimaActividadCompartida(this.documento));
    if (Date.now() - ultimaActividad < this.config.inactividadMinutos * MS_POR_MINUTO) return false;
    this.detener();
    void this.cerrarPorInactividad();
    return true;
  }

  private async cerrarPorInactividad(): Promise<void> {
    await this.sesion.salir();
    await this.router.navigate([this.config.rutas.ingresar], { queryParams: { [PARAMETRO_MOTIVO]: MOTIVO_INACTIVIDAD } });
  }
}

/** Texto para `document.cookie`, con las opciones de la cookie de sesión. */
export function cookieDeUltimaActividad(momento: number, protocolo: string, dominioCookie: string | undefined): string {
  const { path, sameSite, secure, domain } = opcionesCookie(protocolo, dominioCookie);
  return [
    `${COOKIE_ULTIMA_ACTIVIDAD}=${momento}`,
    `path=${path}`,
    `samesite=${sameSite}`,
    ...(secure ? ['secure'] : []),
    ...(domain ? [`domain=${domain}`] : []),
  ].join('; ');
}

/** Sin cookie, o con las cookies bloqueadas, devuelve 0: se sigue solo con la pestaña actual. */
function leerUltimaActividadCompartida(documento: Document): number {
  const prefijo = `${COOKIE_ULTIMA_ACTIVIDAD}=`;
  try {
    const cookie = documento.cookie.split('; ').find((texto) => texto.startsWith(prefijo));
    return Number(cookie?.slice(prefijo.length)) || 0;
  } catch {
    return 0;
  }
}
