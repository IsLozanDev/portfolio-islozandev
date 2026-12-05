import type { TenantContext } from '@vitrina/plataforma/kernel';
import type { TypeOrmUnitOfWork } from '@vitrina/plataforma/kernel-infra';
import type { EntityManager, Repository } from 'typeorm';
import type { RepositorioSitios } from '../../application/ports/repositorio-sitios.js';
import { ConflictoVersionError, SitioYaExisteError, SubdominioNoDisponibleError } from '../../domain/errores.js';
import type { Sitio } from '../../domain/sitio.js';
import { SitioEntidad, type FilaSitio } from './entidades.js';
import { cambiosDeSitio, filaDesdeSitio, sitioDesdeFila } from './mapeo.js';
import { traducirViolacionUnica } from './violacion-unica.js';

/** cms.sitio sobre el EntityManager de la transacción activa. Filtra por el tenant del contexto además de la RLS (regla 3). */
export class RepositorioSitiosTypeOrm implements RepositorioSitios {
  constructor(
    private readonly unidadDeTrabajo: TypeOrmUnitOfWork,
    private readonly contexto: TenantContext,
  ) {}

  porId(sitioId: string): Promise<Sitio | null> {
    return this.buscar({ id: sitioId });
  }

  porProducto(productoCodigo: string): Promise<Sitio | null> {
    return this.buscar({ productoCodigo });
  }

  async listar(): Promise<Sitio[]> {
    const filas = await this.repositorio
      .createQueryBuilder('sitio')
      .where('sitio.tenantId = :tenantId', { tenantId: this.tenantId })
      .orderBy('sitio.productoCodigo')
      .getMany();
    return filas.map(sitioDesdeFila);
  }

  insertar(sitio: Sitio): Promise<void> {
    return traducirViolacionUnica(() => this.repositorio.insert(filaDesdeSitio(sitio)), {
      sitio_subdominio_key: () => new SubdominioNoDisponibleError(),
      sitio_tenant_id_producto_codigo_key: () => new SitioYaExisteError(sitio.productoCodigo),
    });
  }

  async actualizar(sitio: Sitio, versionEsperada: number): Promise<void> {
    const resultado = await this.repositorio.update({ id: sitio.id, tenantId: this.tenantId, version: versionEsperada }, cambiosDeSitio(sitio));
    if (resultado.affected !== 1) throw new ConflictoVersionError();
  }

  private async buscar(criterio: Partial<Pick<FilaSitio, 'id' | 'productoCodigo'>>): Promise<Sitio | null> {
    const fila = await this.repositorio.findOneBy({ ...criterio, tenantId: this.tenantId });
    return fila ? sitioDesdeFila(fila) : null;
  }

  private get repositorio(): Repository<FilaSitio> {
    return this.manager.getRepository(SitioEntidad);
  }

  private get manager(): EntityManager {
    return this.unidadDeTrabajo.manager;
  }

  private get tenantId(): string {
    return this.contexto.current().tenantId;
  }
}
