import type { TenantContext } from '@vitrina/plataforma/kernel';
import type { TypeOrmUnitOfWork } from '@vitrina/plataforma/kernel-infra';
import { In, type EntityManager, type Repository, type SelectQueryBuilder } from 'typeorm';
import type { RepositorioPaginas } from '../../application/ports/repositorio-paginas.js';
import { ConflictoVersionPaginaError, SlugEnUsoError } from '../../domain/errores.js';
import type { EstadoVersionPagina, Pagina, VersionPagina } from '../../domain/pagina.js';
import { SitioEntidad, type FilaSitio } from './entidades.js';
import { PaginaEntidad, VersionPaginaEntidad, type FilaPagina, type FilaVersionPagina } from './entidades-paginas.js';
import { cambiosDePagina, filaDesdePagina, filaDesdeVersion, paginaDesdeFila } from './mapeo-paginas.js';
import { traducirViolacionUnica } from './violacion-unica.js';

const ESTADOS_VIGENTES = ['BORRADOR', 'PUBLICADA'];
const ESTADO_ARCHIVADA = 'ARCHIVADA';
const SLUG_UNICO_POR_SITIO = { pagina_sitio_id_slug_key: () => new SlugEnUsoError() };

interface UltimoNumero {
  paginaId: string;
  ultimo: number;
}

/**
 * cms.pagina y cms.version_pagina sobre el EntityManager de la transacción activa. Filtra por el tenant del contexto
 * además de la RLS (regla 3). El código de producto de la página sale de su sitio.
 */
export class RepositorioPaginasTypeOrm implements RepositorioPaginas {
  constructor(
    private readonly unidadDeTrabajo: TypeOrmUnitOfWork,
    private readonly contexto: TenantContext,
  ) {}

  async porId(paginaId: string): Promise<Pagina | null> {
    const fila = await this.consulta().andWhere('pagina.id = :paginaId', { paginaId }).getOne();
    return this.reconstituirUna(fila);
  }

  async listarDelSitio(sitioId: string): Promise<Pagina[]> {
    const filas = await this.consulta()
      .andWhere('pagina.sitioId = :sitioId', { sitioId })
      .orderBy('pagina.esPortada', 'DESC')
      .addOrderBy('pagina.slug')
      .getMany();
    return this.reconstituir(filas);
  }

  contarDelSitio(sitioId: string): Promise<number> {
    return this.consulta().andWhere('pagina.sitioId = :sitioId', { sitioId }).getCount();
  }

  async portadaDelSitio(sitioId: string): Promise<Pagina | null> {
    const fila = await this.consulta().andWhere('pagina.sitioId = :sitioId', { sitioId }).andWhere('pagina.esPortada = true').getOne();
    return this.reconstituirUna(fila);
  }

  async insertar(pagina: Pagina): Promise<void> {
    await traducirViolacionUnica(() => this.paginas.insert(filaDesdePagina(pagina)), SLUG_UNICO_POR_SITIO);
    if (pagina.borrador) await this.versiones.insert(filaDesdeVersion(pagina, pagina.borrador));
  }

  async actualizar(pagina: Pagina, versionEsperada: number): Promise<void> {
    await traducirViolacionUnica(async () => {
      const resultado = await this.paginas.update({ id: pagina.id, tenantId: this.tenantId, version: versionEsperada }, cambiosDePagina(pagina));
      if (resultado.affected !== 1) throw new ConflictoVersionPaginaError();
    }, SLUG_UNICO_POR_SITIO);
    await this.guardarVersiones(pagina);
  }

  async eliminar(pagina: Pagina): Promise<void> {
    await this.versiones.delete({ paginaId: pagina.id, tenantId: this.tenantId });
    await this.paginas.delete({ id: pagina.id, tenantId: this.tenantId });
  }

  async podarArchivadas(paginaId: string, conservar: number): Promise<number> {
    const sobrantes = await this.versiones
      .createQueryBuilder('version')
      .select('version.id', 'id')
      .where('version.tenantId = :tenantId', { tenantId: this.tenantId })
      .andWhere('version.paginaId = :paginaId', { paginaId })
      .andWhere('version.estado = :archivada', { archivada: ESTADO_ARCHIVADA })
      .orderBy('version.numero', 'DESC')
      .offset(conservar)
      .getRawMany<{ id: string }>();
    if (sobrantes.length === 0) return 0;
    await this.versiones.delete({ id: In(sobrantes.map((sobrante) => sobrante.id)), tenantId: this.tenantId });
    return sobrantes.length;
  }

  /**
   * En este orden por los índices únicos parciales: primero se borra el borrador descartado y se archiva la que deja de
   * estar publicada; después se guarda la publicada y el borrador.
   */
  private async guardarVersiones(pagina: Pagina): Promise<void> {
    if (pagina.borradorDescartadoId) await this.versiones.delete({ id: pagina.borradorDescartadoId, tenantId: this.tenantId });
    const porGuardar = [pagina.versionArchivada, pagina.publicada, pagina.borrador].filter((version): version is VersionPagina => version !== null);
    for (const version of porGuardar) await this.versiones.upsert(filaDesdeVersion(pagina, version), ['id']);
  }

  private async reconstituirUna(fila: FilaPagina | null): Promise<Pagina | null> {
    if (!fila) return null;
    const [pagina] = await this.reconstituir([fila]);
    return pagina ?? null;
  }

  private async reconstituir(filas: FilaPagina[]): Promise<Pagina[]> {
    if (filas.length === 0) return [];
    const paginaIds = filas.map((fila) => fila.id);
    const vigentes = await this.versionesVigentes(paginaIds);
    const ultimos = await this.ultimosNumeros(paginaIds);
    const productos = await this.productosDeSitios([...new Set(filas.map((fila) => fila.sitioId))]);
    return filas.map((fila) =>
      paginaDesdeFila(fila, {
        productoCodigo: productos.get(fila.sitioId) ?? '',
        ultimoNumeroVersion: ultimos.get(fila.id) ?? 0,
        borrador: versionEnEstado(vigentes, fila.id, 'BORRADOR'),
        publicada: versionEnEstado(vigentes, fila.id, 'PUBLICADA'),
      }),
    );
  }

  private versionesVigentes(paginaIds: string[]): Promise<FilaVersionPagina[]> {
    return this.versiones
      .createQueryBuilder('version')
      .where('version.tenantId = :tenantId', { tenantId: this.tenantId })
      .andWhere('version.paginaId IN (:...paginaIds)', { paginaIds })
      .andWhere('version.estado IN (:...estados)', { estados: ESTADOS_VIGENTES })
      .getMany();
  }

  private async ultimosNumeros(paginaIds: string[]): Promise<Map<string, number>> {
    const filas = await this.versiones
      .createQueryBuilder('version')
      .select('version.paginaId', 'paginaId')
      .addSelect('MAX(version.numero)', 'ultimo')
      .where('version.tenantId = :tenantId', { tenantId: this.tenantId })
      .andWhere('version.paginaId IN (:...paginaIds)', { paginaIds })
      .groupBy('version.paginaId')
      .getRawMany<UltimoNumero>();
    return new Map(filas.map((fila) => [fila.paginaId, Number(fila.ultimo)]));
  }

  private async productosDeSitios(sitioIds: string[]): Promise<Map<string, string>> {
    const sitios = await this.manager.getRepository<FilaSitio>(SitioEntidad).findBy({ id: In(sitioIds), tenantId: this.tenantId });
    return new Map(sitios.map((sitio) => [sitio.id, sitio.productoCodigo]));
  }

  private consulta(): SelectQueryBuilder<FilaPagina> {
    return this.paginas.createQueryBuilder('pagina').where('pagina.tenantId = :tenantId', { tenantId: this.tenantId });
  }

  private get paginas(): Repository<FilaPagina> {
    return this.manager.getRepository(PaginaEntidad);
  }

  private get versiones(): Repository<FilaVersionPagina> {
    return this.manager.getRepository(VersionPaginaEntidad);
  }

  private get manager(): EntityManager {
    return this.unidadDeTrabajo.manager;
  }

  private get tenantId(): string {
    return this.contexto.current().tenantId;
  }
}

function versionEnEstado(versiones: readonly FilaVersionPagina[], paginaId: string, estado: EstadoVersionPagina): FilaVersionPagina | null {
  return versiones.find((version) => version.paginaId === paginaId && version.estado === estado) ?? null;
}
