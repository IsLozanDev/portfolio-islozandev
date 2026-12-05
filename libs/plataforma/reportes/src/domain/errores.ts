import { DomainError, ForbiddenError, NotFoundError, ValidationError } from '@vitrina/plataforma/kernel';

/** CLI del manifiesto: la forma de una definición o su relación con la vista. Ninguna se registra (TR-RF-096). */
export class DefinicionReporteInvalidaError extends ValidationError {
  override readonly code = 'DEFINICION_REPORTE_INVALIDA';

  constructor(readonly detalles: readonly string[]) {
    super(`Definición de reporte inválida: ${detalles.join('; ')}`);
  }
}

/** CLI del manifiesto: la vista no garantiza el aislamiento por tenant o por sucursal (TR-CA-236). */
export class VistaSinAislamientoError extends ValidationError {
  override readonly code = 'VISTA_SIN_AISLAMIENTO';

  constructor(codigo: string, vista: string, motivo: string) {
    super(`El reporte ${codigo} se rechaza: la vista ${vista} ${motivo}`);
  }
}

/** HTTP 404. También si está inactivo o el actor no tiene su permiso: no revela que existe. */
export class ReporteNoEncontradoError extends NotFoundError {
  override readonly code = 'REPORTE_NO_ENCONTRADO';

  constructor() {
    super('El reporte no existe');
  }
}

/** HTTP 422. Nombra el filtro: obligatorio ausente, no declarado o con un valor del tipo equivocado. */
export class FiltroInvalidoError extends ValidationError {
  override readonly code = 'FILTRO_INVALIDO';

  constructor(
    readonly filtro: string,
    motivo: string,
  ) {
    super(`El filtro ${filtro} ${motivo}`);
  }
}

/** HTTP 422. Más de MAXIMO_FILAS_SINCRONO filas: el segundo plano llega con el spec 81. */
export class ReporteDemasiadoGrandeError extends DomainError {
  readonly code = 'REPORTE_DEMASIADO_GRANDE';

  constructor(
    readonly filas: number,
    readonly maximo: number,
  ) {
    super(`El reporte tiene ${conMiles(filas)} filas; el máximo en pantalla es ${conMiles(maximo)}. Acote los filtros`);
  }
}

/** HTTP 403. Sin alcance TENANT con el permiso del reporte solo se ve la sucursal de X-Sucursal-Id. */
export class SucursalFueraDeAlcanceError extends ForbiddenError {
  override readonly code = 'SUCURSAL_FUERA_DE_ALCANCE';

  constructor() {
    super('No tiene alcance sobre esa sucursal o sobre todo el tenant');
  }
}

/** HTTP 403. Un reporte de alcance TENANT solo lo ejecuta quien alcanza el tenant con su permiso. */
export class AlcanceTenantRequeridoError extends ForbiddenError {
  override readonly code = 'ALCANCE_TENANT_REQUERIDO';

  constructor() {
    super('Este reporte es de todo el tenant y su permiso no le alcanza el tenant');
  }
}

/** «10 000»: separador de miles con espacio, como los mensajes del spec. */
function conMiles(numero: number): string {
  return String(numero).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}
