import type { EstadoDominio } from '../domain/dominio.js';
import type { DominioPorVerificar } from './ports/lectura-publica.js';
import { publicarEventos, type DependenciasCms } from './dependencias-cms.js';
import { avanzarVerificacion } from './verificacion-dominio.js';

export type Avisar = (mensaje: string, datos: Record<string, unknown>) => void;

const ESTADOS_POR_VERIFICAR: readonly EstadoDominio[] = ['PENDIENTE_DNS', 'VERIFICADO'];
const EVENTO_VERIFICACION_FALLA = 'cms.dominio.verificacion_falla';

export interface DependenciasVerificacionPeriodica
  extends Pick<
    DependenciasCms,
    'unidadDeTrabajo' | 'contexto' | 'reloj' | 'publicador' | 'dominios' | 'lecturaPublica' | 'resolutorDns' | 'proveedorDominios'
  > {
  avisar: Avisar;
}

export interface ResultadoVerificacionDominios {
  revisados: number;
  activados: number;
  vencidos: number;
  fallidos: number;
}

/**
 * Lo corre el worker cada `CMS_VERIFICACION_CADA_MS`. Un dominio por transacción, en su tenant: un fallo no frena a
 * los demás. Idempotente: un dominio que ya avanzó no vuelve a la lista.
 */
export class VerificarDominiosPendientes {
  constructor(private readonly dependencias: DependenciasVerificacionPeriodica) {}

  async ejecutar(): Promise<ResultadoVerificacionDominios> {
    const resultado: ResultadoVerificacionDominios = { revisados: 0, activados: 0, vencidos: 0, fallidos: 0 };
    for (const pendiente of await this.dependencias.lecturaPublica.dominiosPorVerificar()) {
      try {
        const estado = await this.verificar(pendiente);
        resultado.revisados += 1;
        if (estado === 'ACTIVO') resultado.activados += 1;
        if (estado === 'ERROR') resultado.vencidos += 1;
      } catch (error) {
        resultado.fallidos += 1;
        // Solo ids y el tipo de error: sin datos personales (TR-RNF-026).
        this.dependencias.avisar('No se pudo verificar un dominio propio', {
          evento: EVENTO_VERIFICACION_FALLA,
          dominio_id: pendiente.dominioId,
          tenant_id: pendiente.tenantId,
          error: error instanceof Error ? error.name : typeof error,
        });
      }
    }
    return resultado;
  }

  private verificar({ dominioId, tenantId }: DominioPorVerificar): Promise<EstadoDominio | null> {
    const { contexto, unidadDeTrabajo, reloj, dominios, publicador } = this.dependencias;
    return contexto.run({ tenantId }, () =>
      unidadDeTrabajo.run(async () => {
        const dominio = await dominios.porId(dominioId);
        // Retirado o verificado a mano entre la lectura y esta transacción.
        if (!dominio || !ESTADOS_POR_VERIFICAR.includes(dominio.estado)) return null;
        const versionLeida = dominio.version;
        await avanzarVerificacion(this.dependencias, dominio, reloj.now());
        await dominios.actualizar(dominio, versionLeida);
        await publicarEventos(publicador, dominio);
        return dominio.estado;
      }),
    );
  }
}
