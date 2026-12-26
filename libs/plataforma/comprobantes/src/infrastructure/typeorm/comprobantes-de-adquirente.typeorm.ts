import type { TenantContext } from '@vitrina/plataforma/kernel';
import type { TypeOrmUnitOfWork } from '@vitrina/plataforma/kernel-infra';
import { Brackets } from 'typeorm';
import type { LecturaComprobantesDeAdquirente } from '../../application/contar-comprobantes-de-adquirente.js';
import type { AdquirenteBuscado } from '../../application/ports/conteo-comprobantes.port.js';
import { ComprobanteEntidad } from './entidades-comprobante.js';

/** fe.comprobante del tenant del contexto, además de la RLS (regla 3). */
export class ComprobantesDeAdquirenteTypeOrm implements LecturaComprobantesDeAdquirente {
  constructor(
    private readonly unidadDeTrabajo: TypeOrmUnitOfWork,
    private readonly contexto: TenantContext,
  ) {}

  contar({ personaId, tipoDocumento, numero }: AdquirenteBuscado): Promise<number> {
    return this.unidadDeTrabajo.manager
      .getRepository(ComprobanteEntidad)
      .createQueryBuilder('comprobante')
      .where('comprobante.tenant_id = :tenantId', { tenantId: this.contexto.current().tenantId })
      .andWhere(
        new Brackets((delAdquirente) => {
          delAdquirente.where('comprobante.adquirente_tipo_doc = :tipoDocumento AND comprobante.adquirente_numero = :numero', { tipoDocumento, numero });
          if (personaId !== null) delAdquirente.orWhere('comprobante.adquirente_persona_id = :personaId', { personaId });
        }),
      )
      .getCount();
  }
}
