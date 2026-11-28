import type { Clock, EventPublisher, TenantContext, UnitOfWork } from '@vitrina/plataforma/kernel';
import { CODIGO_SUNAT_POR_TIPO, formatearNumero } from '../domain/comprobante/tipo-comprobante.js';
import { envioPorVencer, type EnvioPorVencerEvento } from '../domain/eventos-fe.js';
import type { ReintentoEnvio } from '../domain/reintento/reintento-envio.js';
import type { ColaEnviosFe } from './ports/cola-envios-fe.js';
import type { RepositorioComprobantes } from './ports/repositorio-comprobantes.js';
import type { ReintentoDebido, RepositorioReintentos } from './ports/repositorio-reintentos.js';

type Registrar = (mensaje: string, datos: Record<string, unknown>) => void;

/** Por barrido; con 500 por minuto y concurrencia 4 del worker, una caída larga no satura SUNAT al volver. */
export const LIMITE_BARRIDO = 500;

export const EVENTOS_LOG_BARRIDO = {
  /** Spec 56, TR-CA-154: crítico, va a Sentry con el tenant, el comprobante y la serie-número. */
  envioPorVencer: 'fe.envio.por_vencer',
  alertaFallida: 'fe.envio.alerta_fallida',
} as const;

export interface DependenciasBarridoReintentos {
  unidadDeTrabajo: UnitOfWork;
  contexto: TenantContext;
  reloj: Clock;
  publicador: EventPublisher;
  reintentos: RepositorioReintentos;
  comprobantes: Pick<RepositorioComprobantes, 'porId'>;
  cola: Pick<ColaEnviosFe, 'encolarDelCalendario'>;
  avisar: Registrar;
  /** Error crítico: log y Sentry (REPORTADOR_ERRORES). */
  alertar: Registrar;
}

export interface ResultadoBarridoReintentos {
  encolados: number;
  alertados: number;
}

/**
 * Spec 56 (TR-RF-060). Cada minuto encola los reintentos debidos de todos los tenants y alerta, una sola vez, los que
 * siguen pendientes a 24 h del plazo. Las funciones entre tenants solo dan ids: cada alerta relee la fila con el
 * contexto de su tenant y la RLS. Encolar de más no envía dos veces: el jobId lleva el intento y el procesador descarta
 * lo que ya no está PENDIENTE_ENVIO.
 */
export class BarrerReintentosEnvio {
  constructor(private readonly dependencias: DependenciasBarridoReintentos) {}

  async ejecutar(): Promise<ResultadoBarridoReintentos> {
    const ahora = this.dependencias.reloj.now();
    return { encolados: await this.encolarDebidos(ahora), alertados: await this.alertarPorVencer(ahora) };
  }

  private async encolarDebidos(ahora: Date): Promise<number> {
    const { reintentos, cola } = this.dependencias;
    const debidos = await reintentos.debidos(ahora, LIMITE_BARRIDO);
    for (const debido of debidos) await cola.encolarDelCalendario(debido);
    return debidos.length;
  }

  /** Una alerta que falla (otro barrido la marcó antes, base caída) no detiene las demás: sale en el próximo barrido. */
  private async alertarPorVencer(ahora: Date): Promise<number> {
    let alertados = 0;
    for (const debido of await this.dependencias.reintentos.porAlertar(ahora, LIMITE_BARRIDO)) {
      try {
        if (await this.alertar(debido, ahora)) alertados += 1;
      } catch (error) {
        this.dependencias.avisar(EVENTOS_LOG_BARRIDO.alertaFallida, { comprobante_id: debido.comprobanteId, error: nombreDe(error) });
      }
    }
    return alertados;
  }

  /** Marca, publica y, después del commit, reporta el crítico. */
  private async alertar({ tenantId, comprobanteId }: ReintentoDebido, ahora: Date): Promise<boolean> {
    const { contexto, unidadDeTrabajo } = this.dependencias;
    const carga = await contexto.run({ tenantId }, () => unidadDeTrabajo.run(() => this.marcarYPublicar(comprobanteId, ahora)));
    if (carga === null) return false;
    this.dependencias.alertar(EVENTOS_LOG_BARRIDO.envioPorVencer, {
      tenant_id: tenantId,
      comprobante_id: comprobanteId,
      comprobante: formatearNumero(carga.serie, carga.numero),
      vence_envio_en: carga.vence_envio_en,
      intentos: carga.intentos,
    });
    return true;
  }

  private async marcarYPublicar(comprobanteId: string, ahora: Date): Promise<EnvioPorVencerEvento | null> {
    const { reintentos, comprobantes, publicador } = this.dependencias;
    const reintento = await reintentos.porComprobante(comprobanteId);
    const comprobante = await comprobantes.porId(comprobanteId);
    if (!reintento?.debeAlertar(ahora) || !comprobante) return null;
    const versionLeida = reintento.datos.version;
    reintento.marcarAlertado(ahora);
    await reintentos.guardar(reintento, versionLeida);
    const { tipo, serie, numero, fechaEmision } = comprobante.datos;
    const carga = cargaPorVencer(reintento, { tipo: CODIGO_SUNAT_POR_TIPO[tipo], serie, numero, fechaEmision });
    await publicador.publish(envioPorVencer(reintento.datos.version, carga, ahora));
    return carga;
  }
}

/** Sin datos del adquirente (TR-RNF-026). */
function cargaPorVencer(
  reintento: ReintentoEnvio,
  { tipo, serie, numero, fechaEmision }: { tipo: string; serie: string; numero: number; fechaEmision: string },
): EnvioPorVencerEvento {
  const { comprobanteId, venceEnvioEn, intentos, ultimoResultado } = reintento.datos;
  return {
    comprobante_id: comprobanteId,
    tipo,
    serie,
    numero,
    fecha_emision: fechaEmision,
    vence_envio_en: venceEnvioEn.toISOString(),
    intentos,
    ultimo_resultado: ultimoResultado,
  };
}

/** Solo el nombre: el mensaje puede traer la URL de la base o de Redis (TR-RNF-026). */
function nombreDe(error: unknown): string {
  return error instanceof Error ? error.name : typeof error;
}
