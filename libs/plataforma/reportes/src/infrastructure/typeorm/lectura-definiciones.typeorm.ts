import type { TypeOrmUnitOfWork } from '@vitrina/plataforma/kernel-infra';
import type { LecturaDefinicionesReporte } from '../../application/ports/repositorio-definiciones.js';
import type { DefinicionReporte } from '../../domain/definicion-reporte.js';
import { DefinicionReporteEntidad } from './entidades.js';
import { definicionDesdeFila } from './mapeo.js';

/** rep.definicion es global: no lleva tenant ni RLS. Usa el EntityManager de la transacción activa. */
export class LecturaDefinicionesReporteTypeOrm implements LecturaDefinicionesReporte {
  constructor(private readonly unidadDeTrabajo: TypeOrmUnitOfWork) {}

  async activas(): Promise<DefinicionReporte[]> {
    const filas = await this.repositorio().find({ where: { activo: true }, order: { codigo: 'ASC' } });
    return filas.map(definicionDesdeFila);
  }

  async activa(codigo: string): Promise<DefinicionReporte | null> {
    const fila = await this.repositorio().findOne({ where: { codigo, activo: true } });
    return fila ? definicionDesdeFila(fila) : null;
  }

  private repositorio() {
    return this.unidadDeTrabajo.manager.getRepository(DefinicionReporteEntidad);
  }
}
