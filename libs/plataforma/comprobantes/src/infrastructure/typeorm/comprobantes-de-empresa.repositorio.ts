import type { TenantContext } from '@vitrina/plataforma/kernel';
import type { TypeOrmUnitOfWork } from '@vitrina/plataforma/kernel-infra';
import type { ComprobantesDeEmpresa } from '../../application/ports/comprobantes-de-empresa.js';
import { ComprobanteEntidad } from './entidades-comprobante.js';

/** fe.comprobante del tenant del contexto, además de la RLS (regla 3). */
export class ComprobantesDeEmpresaTypeOrm implements ComprobantesDeEmpresa {
  constructor(
    private readonly unidadDeTrabajo: TypeOrmUnitOfWork,
    private readonly contexto: TenantContext,
  ) {}

  tieneAlguno(empresaId: string): Promise<boolean> {
    return this.unidadDeTrabajo.manager.getRepository(ComprobanteEntidad).existsBy({ tenantId: this.contexto.current().tenantId, empresaId });
  }
}
