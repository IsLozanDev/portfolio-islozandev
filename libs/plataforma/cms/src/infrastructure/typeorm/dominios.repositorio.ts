import type { TenantContext } from '@vitrina/plataforma/kernel';
import type { TypeOrmUnitOfWork } from '@vitrina/plataforma/kernel-infra';
import type { Repository, SelectQueryBuilder } from 'typeorm';
import type { RepositorioDominios } from '../../application/ports/repositorio-dominios.js';
import type { Dominio } from '../../domain/dominio.js';
import { ConflictoVersionError, DominioEnUsoError, DominioPropioExistenteError } from '../../domain/errores.js';
import { DominioEntidad, SitioEntidad, type FilaDominio } from './entidades.js';
import { cambiosDeDominio, dominioDesdeFila, filaDesdeDominio } from './mapeo.js';
import { traducirViolacionUnica } from './violacion-unica.js';

const ESTADO_RETIRADO = 'RETIRADO';
/** El subdominio de la plataforma va primero en la lista del sitio. */
const ORDEN_TIPO = "CASE WHEN dominio.tipo = 'SUBDOMINIO' THEN 0 ELSE 1 END";

/**
 * cms.dominio sobre el EntityManager de la transacción activa. Filtra por el tenant del contexto además de la RLS
 * (regla 3). El código de producto del dominio sale de su sitio.
 */
export class RepositorioDominiosTypeOrm implements RepositorioDominios {
  constructor(
    private readonly unidadDeTrabajo: TypeOrmUnitOfWork,
    private readonly contexto: TenantContext,
  ) {}

  async porId(dominioId: string): Promise<Dominio | null> {
    const fila = await this.consulta().andWhere('dominio.id = :dominioId', { dominioId }).getOne();
    return fila ? dominioDesdeFila(fila, await this.productoDelSitio(fila.sitioId)) : null;
  }

  async vigentesDelSitio(sitioId: string): Promise<Dominio[]> {
    const filas = await this.consulta()
      .andWhere('dominio.sitioId = :sitioId', { sitioId })
      .andWhere('dominio.estado <> :retirado', { retirado: ESTADO_RETIRADO })
      .orderBy(ORDEN_TIPO)
      .addOrderBy('dominio.creadoEn')
      .getMany();
    if (filas.length === 0) return [];
    const productoCodigo = await this.productoDelSitio(sitioId);
    return filas.map((fila) => dominioDesdeFila(fila, productoCodigo));
  }

  insertar(dominio: Dominio): Promise<void> {
    return traducirViolacionUnica(() => this.repositorio.insert(filaDesdeDominio(dominio)), {
      dominio_host_vigente: () => new DominioEnUsoError(),
      dominio_propio_vigente: () => new DominioPropioExistenteError(),
    });
  }

  async actualizar(dominio: Dominio, versionEsperada: number): Promise<void> {
    const resultado = await this.repositorio.update(
      { id: dominio.id, tenantId: this.tenantId, version: versionEsperada },
      cambiosDeDominio(dominio),
    );
    if (resultado.affected !== 1) throw new ConflictoVersionError();
  }

  private consulta(): SelectQueryBuilder<FilaDominio> {
    return this.repositorio.createQueryBuilder('dominio').where('dominio.tenantId = :tenantId', { tenantId: this.tenantId });
  }

  /** La FK garantiza el sitio; con la RLS y el filtro por tenant, es del mismo tenant. */
  private async productoDelSitio(sitioId: string): Promise<string> {
    const sitio = await this.unidadDeTrabajo.manager
      .getRepository(SitioEntidad)
      .findOneOrFail({ select: { productoCodigo: true }, where: { id: sitioId, tenantId: this.tenantId } });
    return sitio.productoCodigo;
  }

  private get repositorio(): Repository<FilaDominio> {
    return this.unidadDeTrabajo.manager.getRepository(DominioEntidad);
  }

  private get tenantId(): string {
    return this.contexto.current().tenantId;
  }
}
