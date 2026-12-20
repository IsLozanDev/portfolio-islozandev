import { ConflictError, DomainError, NotFoundError, ValidationError } from '@vitrina/plataforma/kernel';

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

/** HTTP 422. Un campo del marco del sitio (84d): formato, longitud o un enlace a una página o ancla que no corresponde. */
export class MarcoInvalidoError extends ValidationError {
  override readonly code = 'MARCO_INVALIDO';

  constructor(
    readonly campo: string,
    motivo: string,
  ) {
    super(`Marco del sitio, ${campo}: ${motivo}`);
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

/** HTTP 409. El sitio o la página cambió desde que el cliente lo leyó. */
export class ConflictoVersionError extends ConflictError {
  override readonly code = 'CONFLICTO_VERSION';

  constructor(mensaje = 'El sitio cambió desde que lo abrió; recargue y vuelva a intentar') {
    super(mensaje);
  }
}

/** HTTP 409. `CONFLICTO_VERSION` con el texto de la página. */
export class ConflictoVersionPaginaError extends ConflictoVersionError {
  constructor() {
    super('La página cambió desde que la abrió; recargue y vuelva a intentar');
  }
}

/** HTTP 422. Formato, longitud o slug reservado. */
export class SlugInvalidoError extends ValidationError {
  override readonly code = 'SLUG_INVALIDO';

  constructor(motivo: string) {
    super(`Slug inválido: ${motivo}`);
  }
}

/** HTTP 422. Tipo desconocido o contenido que no cumple el esquema de su tipo; trae el índice del bloque y el campo. */
export class BloqueInvalidoError extends ValidationError {
  override readonly code = 'BLOQUE_INVALIDO';

  constructor(
    readonly indice: number,
    readonly campo: string,
    motivo: string,
  ) {
    super(`Bloque ${indice + 1}, ${campo}: ${motivo}`);
  }
}

/** HTTP 422. Más bloques o más bytes de los que admite una versión. */
export class PaginaDemasiadoGrandeError extends ValidationError {
  override readonly code = 'PAGINA_DEMASIADO_GRANDE';

  constructor(motivo: string) {
    super(`La página es demasiado grande: ${motivo}`);
  }
}

/** HTTP 409 (TR-CA-293). Otra página del mismo sitio tiene ese slug. */
export class SlugEnUsoError extends ConflictError {
  override readonly code = 'SLUG_EN_USO';

  constructor() {
    super('El slug ya está en uso en este sitio');
  }
}

/** HTTP 422. El slug no cambia después de la primera publicación: no hay redirecciones. */
export class SlugFijoError extends ValidationError {
  override readonly code = 'SLUG_FIJO';

  constructor() {
    super('El slug de una página que ya se publicó no se puede cambiar');
  }
}

/** HTTP 422. Publicar exige un borrador con al menos un bloque. */
export class PaginaSinBloquesError extends ValidationError {
  override readonly code = 'PAGINA_SIN_BLOQUES';

  constructor() {
    super('Agregue al menos un bloque antes de publicar');
  }
}

/** HTTP 422. El sitio llegó al máximo de páginas. */
export class LimitePaginasError extends ValidationError {
  override readonly code = 'LIMITE_PAGINAS';

  constructor(maximo: number) {
    super(`El sitio admite como máximo ${maximo} páginas`);
  }
}

/** HTTP 409. La portada no se despublica ni se elimina: antes se marca otra. */
export class PaginaEsPortadaError extends ConflictError {
  override readonly code = 'PAGINA_ES_PORTADA';

  constructor() {
    super('La página es la portada del sitio; marque otra como portada antes');
  }
}

/** HTTP 409. La acción exige una página publicada. */
export class PaginaNoPublicadaError extends ConflictError {
  override readonly code = 'PAGINA_NO_PUBLICADA';

  constructor(accion: string) {
    super(`No se puede ${accion} una página que no está publicada`);
  }
}

/** HTTP 409. Solo se elimina una página que nunca se publicó; las demás se despublican. */
export class PaginaYaPublicadaError extends ConflictError {
  override readonly code = 'PAGINA_YA_PUBLICADA';

  constructor() {
    super('La página ya se publicó; despublíquela en vez de eliminarla');
  }
}

/** HTTP 409. No hay borrador que descartar. */
export class SinBorradorError extends ConflictError {
  override readonly code = 'SIN_BORRADOR';

  constructor() {
    super('La página no tiene borrador');
  }
}

/** HTTP 404. También para la página de otro tenant: no revela que existe. */
export class PaginaNoEncontradaError extends NotFoundError {
  override readonly code = 'PAGINA_NO_ENCONTRADA';

  constructor() {
    super('No existe esa página');
  }
}

/** HTTP 400. La dirección a ubicar no cumple el largo, después de recortarla. */
export class DireccionInvalidaError extends ValidationError {
  override readonly code = 'DIRECCION_INVALIDA';

  constructor(minimo: number, maximo: number) {
    super(`La dirección debe tener entre ${minimo} y ${maximo} caracteres`);
  }
}

/** HTTP 429. El usuario pasó su límite de búsquedas o el turno del proveedor siguió ocupado. */
export class BusquedaLimitadaError extends DomainError {
  readonly code = 'BUSQUEDA_LIMITADA';

  constructor() {
    super('Hay muchas búsquedas en este momento; intente de nuevo en unos segundos');
  }
}

/** HTTP 503. El proveedor falló o tardó, falta el contacto del User-Agent o no hay Redis. */
export class GeocodificacionNoDisponibleError extends DomainError {
  readonly code = 'GEOCODIFICACION_NO_DISPONIBLE';

  constructor() {
    super('La búsqueda de direcciones no está disponible ahora');
  }
}
