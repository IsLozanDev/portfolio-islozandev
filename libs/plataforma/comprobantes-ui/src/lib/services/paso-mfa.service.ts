import { inject, Injectable } from '@angular/core';
import { Router } from '@angular/router';
import { CONFIG_AUTH, PARAMETRO_RETORNO, SesionService } from '@vitrina/shared/auth';

/** Las acciones sensibles (exportar, comunicar baja) piden aal2 al pulsarlas, no al entrar a la página (patrón del 20c). */
@Injectable({ providedIn: 'root' })
export class PasoMfaService {
  private readonly router = inject(Router);
  private readonly sesion = inject(SesionService);
  private readonly rutaMfa = inject(CONFIG_AUTH).rutas?.mfa;

  vigente(): boolean {
    return this.sesion.contexto()?.mfaVigente ?? false;
  }

  /** A la verificación, con vuelta a la URL actual (filtros incluidos) o a `retorno`, p. ej. con la acción que se pidió. */
  async verificar(retorno: string = this.router.url): Promise<void> {
    if (!this.rutaMfa) return;
    await this.router.navigate([this.rutaMfa], { queryParams: { [PARAMETRO_RETORNO]: retorno } });
  }
}
