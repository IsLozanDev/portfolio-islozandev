import type { EntityManager } from 'typeorm';
import { EmisorEntidad } from './entidades.js';

const ALIAS_EMISOR = 'emisor';
const ALIAS_DOCUMENTO = 'documento';
const BLOQUEO_EXCLUSIVO = 'pessimistic_write';
const PRIMER_CORRELATIVO = 1;

/** SELECT … FOR UPDATE de la fila del emisor (spec 55): no dispara el trigger de UPDATE de fe.emisor. */
export async function bloquearFilaEmisor(manager: EntityManager, emisorId: string, tenantId: string): Promise<void> {
  await manager
    .getRepository(EmisorEntidad)
    .createQueryBuilder(ALIAS_EMISOR)
    .select(`${ALIAS_EMISOR}.id`)
    .where(`${ALIAS_EMISOR}.id = :emisorId AND ${ALIAS_EMISOR}.tenantId = :tenantId`, { emisorId, tenantId })
    .setLock(BLOQUEO_EXCLUSIVO)
    .getOne();
}

/**
 * `MAX(correlativo) + 1` por emisor y fecha de generación, bajo el bloqueo del emisor. Lo expresa el QueryBuilder:
 * no hace falta SQL crudo.
 */
export async function siguienteCorrelativoDe(
  manager: EntityManager,
  entidad: Parameters<EntityManager['getRepository']>[0],
  filtro: { tenantId: string; emisorId: string; fechaGeneracion: string },
): Promise<number> {
  const fila = await manager
    .getRepository(entidad)
    .createQueryBuilder(ALIAS_DOCUMENTO)
    .select(`COALESCE(MAX(${ALIAS_DOCUMENTO}.correlativo), 0) + 1`, 'siguiente')
    .where(`${ALIAS_DOCUMENTO}.tenantId = :tenantId AND ${ALIAS_DOCUMENTO}.emisorId = :emisorId AND ${ALIAS_DOCUMENTO}.fechaGeneracion = :fechaGeneracion`, filtro)
    .getRawOne<{ siguiente: number | string }>();
  return Number(fila?.siguiente ?? PRIMER_CORRELATIVO);
}
