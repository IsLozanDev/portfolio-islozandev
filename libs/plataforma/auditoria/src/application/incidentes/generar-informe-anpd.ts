import { AuditoriaNoDisponibleError } from '../../domain/errores.js';
import type { Incidente } from '../../domain/incidente/incidente.js';
import type { DatosTenantsAfectados } from '../ports/datos-tenants-afectados.port.js';
import type { EscritorInformeAnpd } from '../ports/escritor-informe-anpd.port.js';
import { ACCIONES_INCIDENTE, auditarIncidente } from './auditoria-incidente.js';
import { incidenteExistente, type DependenciasIncidentes, type Registrar } from './dependencias-incidentes.js';

const EVENTO_LOG_AUDITORIA_FALLIDA = 'aud.incidente.informe.auditoria_error';

export interface DependenciasInformeAnpd extends Pick<DependenciasIncidentes, 'unidadDeTrabajo' | 'reloj' | 'auditoria' | 'verificador' | 'repositorio'> {
  tenantsAfectados: DatosTenantsAfectados;
  escritor: EscritorInformeAnpd;
  /** Log estructurado: solo el nombre del error (TR-RNF-026). */
  avisar: Registrar;
}

/** Recién se llama cuando la descarga quedó auditada: ahí van las cabeceras del archivo. */
export type AbrirDestino = (incidente: Incidente) => NodeJS.WritableStream;

/**
 * Informe XLSX para presentar a la ANPD (TR-RF-091), síncrono y sin guardarlo en ARC. La descarga queda auditada en
 * su propia transacción antes del primer byte: si no se puede auditar, no se entrega (falla cerrado, TR-RNF-013).
 */
export class GenerarInformeAnpd {
  constructor(private readonly dependencias: DependenciasInformeAnpd) {}

  async ejecutar(id: string, abrirDestino: AbrirDestino): Promise<void> {
    const { unidadDeTrabajo, verificador, repositorio, tenantsAfectados, escritor, reloj } = this.dependencias;
    await verificador.exigir();
    const incidente = await unidadDeTrabajo.run(() => incidenteExistente(repositorio, id));
    const afectados = await tenantsAfectados.buscar(incidente.datos.tenantsAfectados);
    await this.auditar(incidente);
    await escritor.escribir({ incidente, tenantsAfectados: afectados, generadoEn: reloj.now() }, abrirDestino(incidente));
  }

  private async auditar(incidente: Incidente): Promise<void> {
    const { unidadDeTrabajo, auditoria, avisar } = this.dependencias;
    try {
      await unidadDeTrabajo.run(() => auditarIncidente(auditoria, ACCIONES_INCIDENTE.descargarInforme, incidente));
    } catch (error) {
      avisar(EVENTO_LOG_AUDITORIA_FALLIDA, { incidente_id: incidente.id, error: error instanceof Error ? error.name : typeof error });
      throw new AuditoriaNoDisponibleError();
    }
  }
}
