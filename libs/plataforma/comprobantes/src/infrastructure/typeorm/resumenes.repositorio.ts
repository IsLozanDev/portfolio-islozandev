import { ConflictError, type TenantContext } from '@vitrina/plataforma/kernel';
import type { TypeOrmUnitOfWork } from '@vitrina/plataforma/kernel-infra';
import type { EntityManager } from 'typeorm';
import type { RepositorioResumenes } from '../../application/ports/repositorio-resumenes.js';
import type { EstadoEnvioAsincrono } from '../../domain/envio-asincrono.js';
import type { CandidatoResumen } from '../../domain/resumen/item-resumen.js';
import type { ResumenDiario } from '../../domain/resumen/resumen-diario.js';
import { bloquearFilaEmisor, siguienteCorrelativoDe } from './bloqueo-emisor.js';
import { ComprobanteEntidad } from './entidades-comprobante.js';
import { ResumenDiarioEntidad, ResumenItemEntidad, SolicitudBajaEntidad } from './entidades-resumen-baja.js';
import { cambiosDeEnvioAsincrono, filaDesdeEnvioAsincrono, filasDeItems, resumenDesdeFilas } from './mapeo-resumen-baja.js';

const MODO_RESUMEN = 'RESUMEN';
const ESTADO_PENDIENTE_ENVIO = 'PENDIENTE_ENVIO';
const PATRON_SERIE_BOLETA = 'B%';
const VIA_RESUMEN = 'RESUMEN';
const SOLICITUD_SOLICITADA = 'SOLICITADA';

interface FilaCandidato {
  comprobanteId: string;
  fechaEmision: string;
}

/** CAST: node-pg convierte `date` en Date con la zona del proceso; el lote agrupa por la fecha de calendario. */
const FECHA_EMISION_TEXTO = 'CAST(comprobante.fechaEmision AS text)';

/** fe.resumen_diario y fe.resumen_item sobre el EntityManager de la transacción activa; filtra por tenant además de la RLS. */
export class RepositorioResumenesTypeOrm implements RepositorioResumenes {
  constructor(
    private readonly unidadDeTrabajo: TypeOrmUnitOfWork,
    private readonly contexto: TenantContext,
  ) {}

  bloquearEmisor(emisorId: string): Promise<void> {
    return bloquearFilaEmisor(this.manager, emisorId, this.tenantId);
  }

  async candidatos(emisorId: string, hasta: string): Promise<CandidatoResumen[]> {
    const adicionar = await this.porAdicionar(emisorId, hasta);
    const anular = await this.porAnular(emisorId, hasta);
    return [
      ...adicionar.map(({ comprobanteId, fechaEmision }) => ({ comprobanteId, fechaEmision, accion: 'ADICIONAR' as const })),
      ...anular.map(({ comprobanteId, fechaEmision }) => ({ comprobanteId, fechaEmision, accion: 'ANULAR' as const })),
    ];
  }

  siguienteCorrelativo(emisorId: string, fechaGeneracion: string): Promise<number> {
    return siguienteCorrelativoDe(this.manager, ResumenDiarioEntidad, { tenantId: this.tenantId, emisorId, fechaGeneracion });
  }

  async insertar(resumen: ResumenDiario): Promise<void> {
    await this.manager.getRepository(ResumenDiarioEntidad).insert(filaDesdeEnvioAsincrono(resumen));
    await this.manager.getRepository(ResumenItemEntidad).insert(filasDeItems(resumen));
  }

  async porId(resumenId: string): Promise<ResumenDiario | null> {
    const fila = await this.manager.getRepository(ResumenDiarioEntidad).findOneBy({ id: resumenId, tenantId: this.tenantId });
    if (!fila) return null;
    const items = await this.manager.getRepository(ResumenItemEntidad).findBy({ resumenId, tenantId: this.tenantId });
    return resumenDesdeFilas(fila, items);
  }

  async idsEnEstado(emisorId: string, estado: EstadoEnvioAsincrono): Promise<string[]> {
    const filas = await this.manager.getRepository(ResumenDiarioEntidad).find({
      select: { id: true },
      where: { tenantId: this.tenantId, emisorId, estado },
      order: { creadoEn: 'ASC', correlativo: 'ASC' },
    });
    return filas.map((fila) => fila.id);
  }

  async actualizar(resumen: ResumenDiario, versionEsperada: number): Promise<void> {
    const resultado = await this.manager
      .getRepository(ResumenDiarioEntidad)
      .update({ id: resumen.id, tenantId: this.tenantId, version: versionEsperada }, cambiosDeEnvioAsincrono(resumen));
    if (resultado.affected !== 1) throw new ConflictError('Otro barrido cambió el resumen diario');
  }

  /** NOT EXISTS de un ítem ADICIONAR: un comprobante de un resumen rechazado no entra solo a otro (TR-CA-147). */
  private porAdicionar(emisorId: string, hasta: string): Promise<FilaCandidato[]> {
    const consulta = this.manager.getRepository(ComprobanteEntidad).createQueryBuilder('comprobante');
    const conItem = consulta
      .subQuery()
      .select('1')
      .from(ResumenItemEntidad, 'item')
      .where("item.comprobanteId = comprobante.id AND item.accion = 'ADICIONAR'")
      .getQuery();
    return consulta
      .select('comprobante.id', 'comprobanteId')
      .addSelect(FECHA_EMISION_TEXTO, 'fechaEmision')
      .where('comprobante.tenantId = :tenantId AND comprobante.emisorId = :emisorId', { tenantId: this.tenantId, emisorId })
      .andWhere('comprobante.modoEnvio = :modo AND comprobante.estado = :estado', { modo: MODO_RESUMEN, estado: ESTADO_PENDIENTE_ENVIO })
      .andWhere('comprobante.serie LIKE :serie AND comprobante.fechaEmision <= :hasta', { serie: PATRON_SERIE_BOLETA, hasta })
      .andWhere(`NOT EXISTS ${conItem}`)
      .orderBy('comprobante.fechaEmision', 'ASC')
      .addOrderBy('comprobante.serie', 'ASC')
      .addOrderBy('comprobante.numero', 'ASC')
      .getRawMany<FilaCandidato>();
  }

  /** Bajas de boleta aún sin resumen y sin ítem ANULAR. */
  private porAnular(emisorId: string, hasta: string): Promise<FilaCandidato[]> {
    const consulta = this.manager.getRepository(SolicitudBajaEntidad).createQueryBuilder('solicitud');
    const conItem = consulta
      .subQuery()
      .select('1')
      .from(ResumenItemEntidad, 'item')
      .where("item.comprobanteId = solicitud.comprobanteId AND item.accion = 'ANULAR'")
      .getQuery();
    return consulta
      .innerJoin(ComprobanteEntidad.options.name, 'comprobante', 'comprobante.id = solicitud.comprobanteId AND comprobante.tenantId = solicitud.tenantId')
      .select('solicitud.comprobanteId', 'comprobanteId')
      .addSelect(FECHA_EMISION_TEXTO, 'fechaEmision')
      .where('solicitud.tenantId = :tenantId AND comprobante.emisorId = :emisorId', { tenantId: this.tenantId, emisorId })
      .andWhere('solicitud.via = :via AND solicitud.estado = :estado AND solicitud.resumenId IS NULL', { via: VIA_RESUMEN, estado: SOLICITUD_SOLICITADA })
      .andWhere('comprobante.fechaEmision <= :hasta', { hasta })
      .andWhere(`NOT EXISTS ${conItem}`)
      .orderBy('solicitud.solicitadoEn', 'ASC')
      .getRawMany<FilaCandidato>();
  }

  private get tenantId(): string {
    return this.contexto.current().tenantId;
  }

  private get manager(): EntityManager {
    return this.unidadDeTrabajo.manager;
  }
}
