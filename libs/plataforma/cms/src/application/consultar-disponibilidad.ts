import { SubdominioInvalidoError } from '../domain/errores.js';
import { esReservado, exigirFormato } from '../domain/subdominio.js';
import type { DependenciasCms } from './dependencias-cms.js';

export const MOTIVOS_NO_DISPONIBLE = ['FORMATO_INVALIDO', 'RESERVADO', 'EN_USO'] as const;
export type MotivoNoDisponible = (typeof MOTIVOS_NO_DISPONIBLE)[number];

export interface Disponibilidad {
  disponible: boolean;
  motivo?: MotivoNoDisponible;
}

/** TR-CA-291: si un subdominio se puede usar, mirando los sitios de toda la plataforma. */
export class ConsultarDisponibilidad {
  constructor(private readonly dependencias: Pick<DependenciasCms, 'unidadDeTrabajo' | 'lecturaPublica'>) {}

  async ejecutar(subdominio: string): Promise<Disponibilidad> {
    if (!tieneFormato(subdominio)) return { disponible: false, motivo: 'FORMATO_INVALIDO' };
    if (esReservado(subdominio)) return { disponible: false, motivo: 'RESERVADO' };
    const { unidadDeTrabajo, lecturaPublica } = this.dependencias;
    const ocupado = await unidadDeTrabajo.run(() => lecturaPublica.subdominioOcupado(subdominio));
    return ocupado ? { disponible: false, motivo: 'EN_USO' } : { disponible: true };
  }
}

function tieneFormato(subdominio: string): boolean {
  try {
    exigirFormato(subdominio);
    return true;
  } catch (error) {
    if (error instanceof SubdominioInvalidoError) return false;
    throw error;
  }
}
