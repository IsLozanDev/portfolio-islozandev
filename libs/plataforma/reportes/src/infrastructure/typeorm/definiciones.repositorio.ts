import { In, type DataSource, type EntityManager, type Repository } from 'typeorm';
import type {
  CambiosDefiniciones,
  DefinicionGuardada,
  RepositorioDefinicionesReporte,
  SesionDefinicionesReporte,
} from '../../application/ports/repositorio-definiciones.js';
import { DefinicionReporteEntidad, type FilaDefinicionReporte } from './entidades.js';
import { camposDe } from './mapeo.js';

/** Corre con la conexión del CLI del manifiesto (dueña de las tablas): rep.definicion es global. */
export class DefinicionesReporteRepositorioTypeOrm implements RepositorioDefinicionesReporte {
  constructor(private readonly dataSource: DataSource) {}

  transaccion<T>(trabajo: (sesion: SesionDefinicionesReporte) => Promise<T>): Promise<T> {
    return this.dataSource.transaction((gestorEntidades) => trabajo(new SesionDefinicionesReporteTypeOrm(gestorEntidades)));
  }
}

class SesionDefinicionesReporteTypeOrm implements SesionDefinicionesReporte {
  private readonly definiciones: Repository<FilaDefinicionReporte>;

  constructor(gestorEntidades: EntityManager) {
    this.definiciones = gestorEntidades.getRepository(DefinicionReporteEntidad);
  }

  deProducto(productoCodigo: string): Promise<DefinicionGuardada[]> {
    return this.definiciones.find({ select: { codigo: true, huella: true, activo: true }, where: { productoCodigo } });
  }

  async aplicar(cambios: CambiosDefiniciones, versionManifiesto: string): Promise<void> {
    const actualizadoEn = new Date();
    if (cambios.crear.length > 0) {
      await this.definiciones.insert(cambios.crear.map((definicion) => ({ ...camposDe(definicion), versionManifiesto, activo: true, actualizadoEn })));
    }
    for (const definicion of cambios.actualizar) {
      const { codigo, ...campos } = camposDe(definicion);
      await this.definiciones.update({ codigo }, { ...campos, versionManifiesto, activo: true, actualizadoEn });
    }
    if (cambios.desactivar.length > 0) {
      await this.definiciones.update({ codigo: In(cambios.desactivar) }, { activo: false, actualizadoEn });
    }
  }
}
