import { UMBRALES_ALERTA_ARCO, type UmbralAlertaArco } from '../../domain/arco/derechos-arco.js';
import { fechaEnPeru } from '../../domain/arco/numero-arco.js';
import type { Registrar } from '../incidentes/dependencias-incidentes.js';
import type { UmbralArcoPendiente, UmbralesArcoPendientes } from '../ports/solicitudes-arco.port.js';
import { ACCIONES_ARCO, auditarSolicitudArco } from './auditoria-arco.js';
import { publicarEventos, type DependenciasArco } from './dependencias-arco.js';

/** Por corrida diaria: las solicitudes abiertas de toda la plataforma con un umbral pendiente. */
export const LIMITE_ALERTAS_ARCO = 500;

export const EVENTOS_LOG_PLAZOS_ARCO = {
  porVencer: 'aud.arco.por_vencer',
  alertaFallida: 'aud.arco.alerta_fallida',
} as const;

export interface DependenciasAlertaArco extends DependenciasArco {
  umbrales: UmbralesArcoPendientes;
  informar: Registrar;
  avisar: Registrar;
}

/**
 * Spec 64 (TR-RNF-116, TR-CA-220). Una vez al día busca las solicitudes abiertas que llegaron al 50 % o al 80 % del
 * plazo y publica `aud.arco.por_vencer` una vez por umbral. La función entre tenants solo da ids: cada alerta relee
 * la solicitud con el contexto de su tenant y la RLS. La PK de aud.alerta_arco y la versión de la solicitud impiden
 * la segunda alerta aunque corran dos workers.
 */
export class AlertarPlazosArco {
  constructor(private readonly dependencias: DependenciasAlertaArco) {}

  async ejecutar(): Promise<number> {
    const ahora = this.dependencias.reloj.now();
    let alertadas = 0;
    for (const pendiente of await this.dependencias.umbrales.listar(fechaEnPeru(ahora), LIMITE_ALERTAS_ARCO)) {
      if (await this.alertarSinDetener(pendiente, ahora)) alertadas += 1;
    }
    return alertadas;
  }

  /** Una alerta que falla (otro worker la emitió antes, base caída) no detiene las demás: sale en la próxima corrida. */
  private async alertarSinDetener(pendiente: UmbralArcoPendiente, ahora: Date): Promise<boolean> {
    try {
      return await this.alertar(pendiente, ahora);
    } catch (error) {
      this.dependencias.avisar(EVENTOS_LOG_PLAZOS_ARCO.alertaFallida, {
        solicitud_id: pendiente.solicitudId,
        error: error instanceof Error ? error.name : typeof error,
      });
      return false;
    }
  }

  private async alertar({ tenantId, solicitudId, umbral }: UmbralArcoPendiente, ahora: Date): Promise<boolean> {
    if (!esUmbral(umbral)) return false;
    const { contexto, unidadDeTrabajo } = this.dependencias;
    const numero = await contexto.run({ tenantId }, () => unidadDeTrabajo.run(() => this.marcarYPublicar(solicitudId, umbral, ahora)));
    if (numero === null) return false;
    this.dependencias.informar(EVENTOS_LOG_PLAZOS_ARCO.porVencer, { tenant_id: tenantId, solicitud_id: solicitudId, numero, umbral });
    return true;
  }

  /** Marca, publica y audita en la transacción del tenant. */
  private async marcarYPublicar(solicitudId: string, umbral: UmbralAlertaArco, ahora: Date): Promise<string | null> {
    const { repositorio, eventos, auditoria } = this.dependencias;
    const solicitud = await repositorio.porId(solicitudId);
    if (!solicitud) return null;
    const versionLeida = solicitud.version;
    if (!solicitud.emitirAlerta(umbral, ahora)) return null;
    await repositorio.actualizar(solicitud, versionLeida);
    await publicarEventos(eventos, solicitud);
    await auditarSolicitudArco(auditoria, ACCIONES_ARCO.alertar, solicitud);
    return solicitud.datos.numero;
  }
}

function esUmbral(umbral: number): umbral is UmbralAlertaArco {
  return (UMBRALES_ALERTA_ARCO as readonly number[]).includes(umbral);
}
