import type { Clock, EventPublisher, TenantContext, UnitOfWork } from '@vitrina/plataforma/kernel';
import { UMBRALES_ALERTA_HORAS, type UmbralAlerta } from '../../domain/incidente/estados-incidente.js';
import type { RepositorioIncidentes, UmbralesPendientes, UmbralPendiente } from '../ports/repositorio-incidentes.port.js';
import { publicarEventos, type Registrar } from './dependencias-incidentes.js';

/** Por corrida: cada 15 min no hay más que unos pocos incidentes abiertos en toda la plataforma. */
export const LIMITE_ALERTAS = 200;
/** Desde «Quedan 8 horas» la alerta es crítica (TR-CA-224): log de error y Sentry. */
const UMBRAL_CRITICO: UmbralAlerta = 40;

export const EVENTOS_LOG_PLAZOS = {
  porVencer: 'aud.incidente.por_vencer',
  alertaFallida: 'aud.incidente.alerta_fallida',
} as const;

export interface DependenciasAlertaPlazos {
  unidadDeTrabajo: UnitOfWork;
  contexto: TenantContext;
  reloj: Clock;
  eventos: EventPublisher;
  repositorio: RepositorioIncidentes;
  umbrales: UmbralesPendientes;
  informar: Registrar;
  avisar: Registrar;
  /** Error crítico: log y Sentry (REPORTADOR_ERRORES). */
  alertar: Registrar;
}

/**
 * Spec 63 (TR-RN-048). Cada 15 min busca los incidentes ABIERTO que cruzaron 24, 40 o 48 h desde la fecha de
 * conocimiento y publica `aud.incidente.por_vencer` una vez por umbral. La función entre tenants solo da ids: cada
 * alerta relee el incidente con el contexto de su tenant y la RLS. La PK de aud.alerta_incidente y la versión del
 * incidente impiden la segunda alerta aunque corran dos workers.
 */
export class AlertarPlazosIncidentes {
  constructor(private readonly dependencias: DependenciasAlertaPlazos) {}

  async ejecutar(): Promise<number> {
    const ahora = this.dependencias.reloj.now();
    let alertados = 0;
    for (const pendiente of await this.dependencias.umbrales.listar(ahora, LIMITE_ALERTAS)) {
      if (await this.alertarSinDetener(pendiente, ahora)) alertados += 1;
    }
    return alertados;
  }

  /** Una alerta que falla (otro worker la emitió antes, base caída) no detiene las demás: sale en la próxima corrida. */
  private async alertarSinDetener(pendiente: UmbralPendiente, ahora: Date): Promise<boolean> {
    try {
      return await this.alertar(pendiente, ahora);
    } catch (error) {
      this.dependencias.avisar(EVENTOS_LOG_PLAZOS.alertaFallida, { incidente_id: pendiente.incidenteId, error: error instanceof Error ? error.name : typeof error });
      return false;
    }
  }

  /** Marca y publica en la transacción del tenant; después del commit, el log (crítico desde las 40 h). */
  private async alertar({ tenantId, incidenteId, umbralHoras }: UmbralPendiente, ahora: Date): Promise<boolean> {
    if (!esUmbral(umbralHoras)) return false;
    const { contexto, unidadDeTrabajo } = this.dependencias;
    const codigo = await contexto.run({ tenantId }, () => unidadDeTrabajo.run(() => this.marcarYPublicar(incidenteId, umbralHoras, ahora)));
    if (codigo === null) return false;
    const datos = { tenant_id: tenantId, incidente_id: incidenteId, codigo, umbral_horas: umbralHoras };
    if (umbralHoras >= UMBRAL_CRITICO) this.dependencias.alertar(EVENTOS_LOG_PLAZOS.porVencer, datos);
    else this.dependencias.informar(EVENTOS_LOG_PLAZOS.porVencer, datos);
    return true;
  }

  private async marcarYPublicar(incidenteId: string, umbral: UmbralAlerta, ahora: Date): Promise<string | null> {
    const { repositorio, eventos } = this.dependencias;
    const incidente = await repositorio.porId(incidenteId);
    if (!incidente) return null;
    const versionLeida = incidente.version;
    if (!incidente.emitirAlerta(umbral, ahora)) return null;
    await repositorio.actualizar(incidente, versionLeida);
    await publicarEventos(eventos, incidente);
    return incidente.datos.codigo;
  }
}

function esUmbral(horas: number): horas is UmbralAlerta {
  return (UMBRALES_ALERTA_HORAS as readonly number[]).includes(horas);
}
