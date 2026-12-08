import type { CalendarioArco } from '@vitrina/plataforma/auditoria';
import type { CalendarioPort } from '@vitrina/plataforma/catalogos';
import type { TenantContext } from '@vitrina/plataforma/kernel';
import type { TypeOrmUnitOfWork } from '@vitrina/plataforma/kernel-infra';

/**
 * Spec 64: el plazo ARCO es del tenant, no de una sucursal. CALENDARIO_PORT usa la sucursal del contexto si la hay;
 * `runEnTenant` sobre el mismo tenant la quita, así cuentan solo los feriados globales y del tenant y el sábado según
 * `plat.calendario.sabado_habil` del tenant.
 */
export class CalendarioArcoCatalogos implements CalendarioArco {
  constructor(
    private readonly calendario: Pick<CalendarioPort, 'sumarDiasHabiles' | 'esDiaHabil'>,
    private readonly unidadDeTrabajo: Pick<TypeOrmUnitOfWork, 'runEnTenant'>,
    private readonly contexto: TenantContext,
  ) {}

  sumarDiasHabiles(fecha: string, dias: number): Promise<string> {
    return this.sinSucursal(() => this.calendario.sumarDiasHabiles(fecha, dias));
  }

  esDiaHabil(fecha: string): Promise<boolean> {
    return this.sinSucursal(() => this.calendario.esDiaHabil(fecha));
  }

  private sinSucursal<T>(trabajo: () => Promise<T>): Promise<T> {
    return this.unidadDeTrabajo.runEnTenant(this.contexto.current().tenantId, trabajo);
  }
}
