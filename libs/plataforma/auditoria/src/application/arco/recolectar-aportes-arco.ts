import { APORTE_CON_ERROR, aporteIntentado, esReintentable, type AporteArco, type ResultadoIntentoAporte } from '../../domain/arco/aporte-arco.js';
import type { SolicitudArco } from '../../domain/arco/solicitud-arco.js';
import type { Registrar } from '../incidentes/dependencias-incidentes.js';
import type { AportanteArco, PuntoDeRetorno, RepositorioAportesArco } from '../ports/aportes-arco.port.js';

export const EVENTO_LOG_APORTE_FALLIDO = 'aud.arco.aporte_fallido';

export interface DependenciasRecoleccion {
  aportantes: readonly AportanteArco[];
  aportes: RepositorioAportesArco;
  puntoDeRetorno: PuntoDeRetorno;
  avisar: Registrar;
}

/**
 * Pide a cada aportante los datos del titular y deja una fila por aportante en aud.aporte_arco, dentro de la
 * transacción de quien llama. La primera vez consulta a todos; después, solo a los que quedaron en PENDIENTE o ERROR.
 */
export class RecolectarAportesArco {
  constructor(private readonly dependencias: DependenciasRecoleccion) {}

  async ejecutar(solicitud: SolicitudArco, ahora: Date): Promise<AporteArco[]> {
    const previos = await this.dependencias.aportes.deSolicitud(solicitud.id);
    const aportes: AporteArco[] = [];
    for (const aportante of this.dependencias.aportantes) {
      const previo = previos.find((aporte) => aporte.aportante === aportante.codigo);
      aportes.push(previo && !esReintentable(previo) ? previo : await this.recolectar(aportante, solicitud, previo, ahora));
    }
    return aportes;
  }

  private async recolectar(aportante: AportanteArco, solicitud: SolicitudArco, previo: AporteArco | undefined, ahora: Date): Promise<AporteArco> {
    const resultado = await this.aportarSinDetener(aportante, solicitud);
    const aporte = aporteIntentado({ solicitudId: solicitud.id, aportante: aportante.codigo }, previo, resultado, ahora);
    await this.dependencias.aportes.guardar(aporte);
    return aporte;
  }

  /** Un aportante que falla no tumba la transacción: queda en ERROR y el log lleva solo ids (TR-RNF-026). */
  private async aportarSinDetener(aportante: AportanteArco, solicitud: SolicitudArco): Promise<ResultadoIntentoAporte> {
    const { puntoDeRetorno, avisar } = this.dependencias;
    try {
      return await puntoDeRetorno.intentar(() => aportante.aportar({ personaTitularId: solicitud.datos.personaTitularId }));
    } catch (error) {
      avisar(EVENTO_LOG_APORTE_FALLIDO, {
        solicitud_id: solicitud.id,
        aportante: aportante.codigo,
        error: error instanceof Error ? error.name : typeof error,
      });
      return APORTE_CON_ERROR;
    }
  }
}
