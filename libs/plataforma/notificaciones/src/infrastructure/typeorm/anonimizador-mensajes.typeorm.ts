import type { TenantContext } from '@vitrina/plataforma/kernel';
import type { TypeOrmUnitOfWork } from '@vitrina/plataforma/kernel-infra';
import { Brackets, type WhereExpressionBuilder } from 'typeorm';
import type { AnonimizadorMensajes, CriterioMensajesDePersona } from '../../application/ports/repositorios.js';
import { ASUNTO_ANONIMIZADO, CUERPO_ANONIMIZADO, DESTINO_ANONIMIZADO } from '../../domain/anonimizacion-mensajes.js';
import { MensajeEntidad } from './entidades.js';

/**
 * Función de base de datos (regla 11): cada fila toma el hash de su propio id, distinto en cada mensaje y sin relación
 * con el correo. El ORM no expresa un valor por fila en un `UPDATE` por lote.
 */
const HASH_DEL_ID = () => `encode(sha256(convert_to(id::text, 'UTF8')), 'hex')`;

/** Spec 68: `UPDATE ... WHERE id IN (SELECT ... LIMIT n)` sobre el EntityManager activo, filtrado por el tenant y la RLS. */
export class AnonimizadorMensajesTypeOrm implements AnonimizadorMensajes {
  constructor(
    private readonly unidadDeTrabajo: TypeOrmUnitOfWork,
    private readonly contexto: TenantContext,
  ) {}

  async anonimizarLote(criterio: CriterioMensajesDePersona, tamano: number): Promise<number> {
    const lote = this.loteDe(criterio, tamano);
    const resultado = await this.unidadDeTrabajo.manager
      .createQueryBuilder()
      .update(MensajeEntidad)
      .set({ destino: DESTINO_ANONIMIZADO, asunto: ASUNTO_ANONIMIZADO, cuerpo: CUERPO_ANONIMIZADO, destinoHash: HASH_DEL_ID, modificadoEn: criterio.hasta })
      .where(`id IN (${lote.getQuery()})`)
      .setParameters(lote.getParameters())
      .execute();
    return resultado.affected ?? 0;
  }

  private loteDe({ personaId, destinoHash, hasta }: CriterioMensajesDePersona, tamano: number) {
    return this.unidadDeTrabajo.manager
      .getRepository(MensajeEntidad)
      .createQueryBuilder('mensaje')
      .select('mensaje.id')
      .where('mensaje.tenant_id = :tenantId', { tenantId: this.contexto.current().tenantId })
      .andWhere('mensaje.creado_en < :hasta', { hasta })
      .andWhere('mensaje.destino <> :anonimizado', { anonimizado: DESTINO_ANONIMIZADO })
      .andWhere(new Brackets((delTitular) => this.delTitular(delTitular, personaId, destinoHash)))
      .orderBy('mensaje.id')
      .limit(tamano);
  }

  private delTitular(condicion: WhereExpressionBuilder, personaId: string | null, destinoHash: string | null): void {
    if (personaId !== null) condicion.orWhere('mensaje.persona_id = :personaId', { personaId });
    if (destinoHash !== null) condicion.orWhere('mensaje.destino_hash = :destinoHash', { destinoHash });
  }
}
