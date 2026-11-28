import type { TenantContext } from '@vitrina/plataforma/kernel';
import type { TypeOrmUnitOfWork } from '@vitrina/plataforma/kernel-infra';
import type { EntityManager } from 'typeorm';
import type { RepositorioRepresentaciones, RepresentacionGuardada } from '../../application/ports/repositorio-representaciones.js';
import { exigirFormatoRepresentacion, type FormatoRepresentacion } from '../../domain/representacion/formato-representacion.js';
import { RepresentacionEntidad, type FilaRepresentacion } from './entidades-representacion.js';

const VERSION_INICIAL = 1;
const AHORA = (): string => 'now()';
const VERSION_SIGUIENTE = (): string => 'version + 1';

/** fe.representacion sobre el EntityManager de la transacción activa; filtra por tenant además de la RLS. */
export class RepositorioRepresentacionesTypeOrm implements RepositorioRepresentaciones {
  constructor(
    private readonly unidadDeTrabajo: TypeOrmUnitOfWork,
    private readonly contexto: TenantContext,
  ) {}

  async obtener(comprobanteId: string, formato: FormatoRepresentacion): Promise<RepresentacionGuardada | null> {
    const fila = await this.manager.getRepository(RepresentacionEntidad).findOneBy({ tenantId: this.tenantId, comprobanteId, formato });
    return fila && representacionDe(fila);
  }

  /**
   * Inserta con ON CONFLICT DO NOTHING y, si la fila ya existía, la reemplaza subiendo la versión. Dos pedidos a la vez
   * no fallan: queda el último (riesgo aceptado en el spec 53).
   */
  async guardar(representacion: RepresentacionGuardada): Promise<void> {
    if (await this.insertarSiNoExiste(representacion)) return;
    await this.manager
      .getRepository(RepresentacionEntidad)
      .createQueryBuilder()
      .update()
      .set({ huella: representacion.huella, archivoId: representacion.archivoId, generadoEn: AHORA, version: VERSION_SIGUIENTE })
      .where({ tenantId: this.tenantId, comprobanteId: representacion.comprobanteId, formato: representacion.formato })
      .execute();
  }

  private async insertarSiNoExiste(representacion: RepresentacionGuardada): Promise<boolean> {
    const resultado = await this.manager
      .getRepository(RepresentacionEntidad)
      .createQueryBuilder()
      .insert()
      .values({ ...representacion, tenantId: this.tenantId, generadoEn: AHORA, version: VERSION_INICIAL })
      .orIgnore()
      .returning('comprobante_id')
      .execute();
    return (resultado.raw as unknown[]).length > 0;
  }

  private get tenantId(): string {
    return this.contexto.current().tenantId;
  }

  private get manager(): EntityManager {
    return this.unidadDeTrabajo.manager;
  }
}

function representacionDe(fila: FilaRepresentacion): RepresentacionGuardada {
  return { comprobanteId: fila.comprobanteId, formato: exigirFormatoRepresentacion(fila.formato), huella: fila.huella, archivoId: fila.archivoId };
}
