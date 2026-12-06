import type { VerificadorOperador } from '@vitrina/plataforma/auditoria';
import type { TenantContext } from '@vitrina/plataforma/kernel';
import type { ExigirOperador } from '../org/operador.js';

const MENSAJE_INCIDENTES = 'Solo el tenant operador puede gestionar incidentes de seguridad de datos';

/** La regla de operador de org para la consola de incidentes (spec 63): aud no importa org (PL-10). */
export class VerificadorOperadorIncidentes implements VerificadorOperador {
  constructor(
    private readonly exigirOperador: Pick<ExigirOperador, 'ejecutar'>,
    private readonly contexto: TenantContext,
  ) {}

  exigir(): Promise<void> {
    return this.exigirOperador.ejecutar({ tenantId: this.contexto.current().tenantId }, MENSAJE_INCIDENTES);
  }
}
