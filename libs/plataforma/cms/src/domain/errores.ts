import { ConflictError, NotFoundError, ValidationError } from '@vitrina/plataforma/kernel';

/** HTTP 422. El producto no tiene dominio base en `plat.cms.dominios_base` o el tenant no tiene suscripción vigente. */
export class ProductoSinSitioError extends ValidationError {
  override readonly code = 'PRODUCTO_SIN_SITIO';

  constructor(productoCodigo: string) {
    super(`El producto ${productoCodigo} no admite sitio para este tenant`);
  }
}

/** HTTP 422. Formato o longitud del subdominio. */
export class SubdominioInvalidoError extends ValidationError {
  override readonly code = 'SUBDOMINIO_INVALIDO';

  constructor(motivo: string) {
    super(`Subdominio inválido: ${motivo}`);
  }
}

/** HTTP 409 (TR-CA-291). Ocupado por otro sitio o reservado por la plataforma: no se distingue cuál. */
export class SubdominioNoDisponibleError extends ConflictError {
  override readonly code = 'SUBDOMINIO_NO_DISPONIBLE';

  constructor() {
    super('El subdominio no está disponible');
  }
}

/** HTTP 409. El tenant ya tiene sitio de ese producto. */
export class SitioYaExisteError extends ConflictError {
  override readonly code = 'SITIO_YA_EXISTE';

  constructor(productoCodigo: string) {
    super(`Ya existe un sitio del producto ${productoCodigo}`);
  }
}

/** HTTP 422. No es un FQDN válido o cae bajo un dominio base de la plataforma. */
export class DominioInvalidoError extends ValidationError {
  override readonly code = 'DOMINIO_INVALIDO';

  constructor(motivo: string) {
    super(`Dominio inválido: ${motivo}`);
  }
}

/** HTTP 409. Otro sitio tiene ese host vigente. */
export class DominioEnUsoError extends ConflictError {
  override readonly code = 'DOMINIO_EN_USO';

  constructor() {
    super('El dominio ya está en uso');
  }
}

/** HTTP 409. El sitio ya tiene un dominio propio vigente: se retira antes de registrar otro. */
export class DominioPropioExistenteError extends ConflictError {
  override readonly code = 'DOMINIO_PROPIO_EXISTENTE';

  constructor() {
    super('El sitio ya tiene un dominio propio; retíralo antes de registrar otro');
  }
}

export class TransicionDominioInvalidaError extends ConflictError {
  override readonly code = 'TRANSICION_DOMINIO_INVALIDA';

  constructor(
    readonly desde: string,
    readonly accion: string,
  ) {
    super(`No se puede ${accion} un dominio en estado ${desde}`);
  }
}

/** HTTP 422. Color, tipografía o archivo de la marca. */
export class MarcaInvalidaError extends ValidationError {
  override readonly code = 'MARCA_INVALIDA';

  constructor(motivo: string) {
    super(`Marca inválida: ${motivo}`);
  }
}

/** HTTP 404. También para el sitio de otro tenant o un host que no resuelve: no revela que existe. */
export class SitioNoEncontradoError extends NotFoundError {
  override readonly code = 'SITIO_NO_ENCONTRADO';

  constructor() {
    super('No existe ese sitio');
  }
}

/** HTTP 404. También para un dominio de otro sitio. */
export class DominioNoEncontradoError extends NotFoundError {
  override readonly code = 'DOMINIO_NO_ENCONTRADO';

  constructor() {
    super('No existe ese dominio');
  }
}

/** HTTP 409. La marca cambió desde que el cliente la leyó. */
export class ConflictoVersionError extends ConflictError {
  override readonly code = 'CONFLICTO_VERSION';

  constructor() {
    super('El sitio cambió desde que lo abrió; recargue y vuelva a intentar');
  }
}
