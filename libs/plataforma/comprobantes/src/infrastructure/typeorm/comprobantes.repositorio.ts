import type { TypeOrmUnitOfWork } from '@vitrina/plataforma/kernel-infra';
import { ConflictError, type TenantContext } from '@vitrina/plataforma/kernel';
import { QueryFailedError, type EntityManager, type FindOptionsWhere } from 'typeorm';
import type { RepositorioComprobantes } from '../../application/ports/repositorio-comprobantes.js';
import type { Comprobante } from '../../domain/comprobante/comprobante.js';
import { monto } from '../../domain/comprobante/dinero.js';
import { tipoDesdeCodigo, type EstadoComprobante, type TipoNotaComprobante } from '../../domain/comprobante/tipo-comprobante.js';
import { EmisionConcurrenteError } from '../../domain/errores.js';
import type { NotaDelOrigen } from '../../domain/nota/saldo.js';
import { ComprobanteEntidad, CuotaComprobanteEntidad, LineaComprobanteEntidad, type FilaComprobante } from './entidades-comprobante.js';
import {
  cambiosDeRespuesta,
  comprobanteDesdeFilas,
  filaDesdeComprobante,
  filasDeCuotas,
  filasDeLineas,
  referenciaDesdeFilas,
  type FilaOrigenNota,
} from './mapeo-comprobante.js';

const VIOLACION_UNICA = '23505';
const RESTRICCION_IDEMPOTENCIA = 'uq_comprobante_idempotencia';
const ALIAS = 'comprobante';
/** El bloqueo de la fila del origen mientras se emite una nota: SELECT … FOR UPDATE, que no dispara el trigger de UPDATE. */
const BLOQUEO_NOTA = 'pessimistic_write';

interface ErrorDelDriver {
  code?: string;
  constraint?: string;
}

function esClaveRepetida(error: unknown): boolean {
  if (!(error instanceof QueryFailedError)) return false;
  const { code, constraint } = (error.driverError ?? {}) as ErrorDelDriver;
  return code === VIOLACION_UNICA && constraint === RESTRICCION_IDEMPOTENCIA;
}

/** fe.comprobante, sus líneas y cuotas sobre el EntityManager de la transacción activa; filtra por tenant además de la RLS. */
export class RepositorioComprobantesTypeOrm implements RepositorioComprobantes {
  constructor(
    private readonly unidadDeTrabajo: TypeOrmUnitOfWork,
    private readonly contexto: TenantContext,
  ) {}

  porClave(claveIdempotencia: string): Promise<Comprobante | null> {
    return this.buscarDelTenant({ claveIdempotencia });
  }

  porId(comprobanteId: string): Promise<Comprobante | null> {
    return this.buscarDelTenant({ id: comprobanteId });
  }

  async porIdParaNota(comprobanteId: string): Promise<Comprobante | null> {
    const fila = await this.manager
      .getRepository(ComprobanteEntidad)
      .createQueryBuilder(ALIAS)
      .where(`${ALIAS}.id = :comprobanteId AND ${ALIAS}.tenantId = :tenantId`, { comprobanteId, tenantId: this.tenantId })
      .setLock(BLOQUEO_NOTA)
      .getOne();
    return fila ? this.completar(fila) : null;
  }

  /** Las notas en cualquier estado: el saldo descarta las rechazadas. */
  async notasDe(comprobanteOrigenId: string): Promise<NotaDelOrigen[]> {
    const filas = await this.manager
      .getRepository(ComprobanteEntidad)
      .createQueryBuilder(ALIAS)
      .select([`${ALIAS}.id`, `${ALIAS}.tipo`, `${ALIAS}.total`, `${ALIAS}.estado`])
      .where(`${ALIAS}.tenantId = :tenantId AND ${ALIAS}.comprobanteOrigenId = :comprobanteOrigenId`, { tenantId: this.tenantId, comprobanteOrigenId })
      .getMany();
    return filas.map((fila) => ({
      tipo: tipoDesdeCodigo(fila.tipo) as TipoNotaComprobante,
      total: monto(fila.total, 'total'),
      estado: fila.estado as EstadoComprobante,
    }));
  }

  async guardar(comprobante: Comprobante): Promise<void> {
    try {
      await this.manager.getRepository(ComprobanteEntidad).insert(filaDesdeComprobante(comprobante));
    } catch (error) {
      if (esClaveRepetida(error)) throw new EmisionConcurrenteError();
      throw error;
    }
    await this.manager.getRepository(LineaComprobanteEntidad).insert(filasDeLineas(comprobante));
    const cuotas = filasDeCuotas(comprobante);
    if (cuotas.length > 0) await this.manager.getRepository(CuotaComprobanteEntidad).insert(cuotas);
  }

  /** Bloqueo optimista: el UPDATE filtra por la versión leída. */
  async actualizarRespuesta(comprobante: Comprobante, versionEsperada: number): Promise<void> {
    const resultado = await this.manager
      .getRepository(ComprobanteEntidad)
      .update({ id: comprobante.id, tenantId: this.tenantId, version: versionEsperada }, cambiosDeRespuesta(comprobante));
    if (resultado.affected !== 1) throw new ConflictError('Otro envío cambió el comprobante; se reintenta');
  }

  async actualizarCdr(comprobante: Comprobante, versionEsperada: number): Promise<void> {
    const { version, modificadoEn, respuesta } = comprobante.datos;
    const resultado = await this.manager
      .getRepository(ComprobanteEntidad)
      .update({ id: comprobante.id, tenantId: this.tenantId, version: versionEsperada }, { cdrArchivoId: respuesta?.cdrArchivoId ?? null, version, modificadoEn });
    if (resultado.affected !== 1) throw new ConflictError('Otro barrido completó el CDR del comprobante');
  }

  async actualizarAnulacion(comprobante: Comprobante, versionEsperada: number): Promise<void> {
    const { estado, version, modificadoEn } = comprobante.datos;
    const resultado = await this.manager
      .getRepository(ComprobanteEntidad)
      .update({ id: comprobante.id, tenantId: this.tenantId, version: versionEsperada }, { estado, version, modificadoEn });
    if (resultado.affected !== 1) throw new ConflictError('Otra respuesta cambió el comprobante antes de anularlo');
  }

  private async buscarDelTenant(criterio: FindOptionsWhere<FilaComprobante>): Promise<Comprobante | null> {
    const fila = await this.manager.getRepository(ComprobanteEntidad).findOneBy({ ...criterio, tenantId: this.tenantId });
    return fila ? this.completar(fila) : null;
  }

  /** Líneas, cuotas y, si es una nota, la serie y el número de su origen. */
  private async completar(fila: FilaComprobante): Promise<Comprobante> {
    const delComprobante = { comprobanteId: fila.id, tenantId: this.tenantId };
    const lineas = await this.manager.getRepository(LineaComprobanteEntidad).findBy(delComprobante);
    const cuotas = await this.manager.getRepository(CuotaComprobanteEntidad).findBy(delComprobante);
    return comprobanteDesdeFilas(fila, lineas, cuotas, referenciaDesdeFilas(fila, await this.origenDe(fila)));
  }

  private async origenDe(fila: FilaComprobante): Promise<FilaOrigenNota | null> {
    if (fila.comprobanteOrigenId === null) return null;
    return this.manager.getRepository(ComprobanteEntidad).findOne({
      select: { id: true, tipo: true, serie: true, numero: true },
      where: { id: fila.comprobanteOrigenId, tenantId: this.tenantId },
    });
  }

  private get tenantId(): string {
    return this.contexto.current().tenantId;
  }

  private get manager(): EntityManager {
    return this.unidadDeTrabajo.manager;
  }
}
