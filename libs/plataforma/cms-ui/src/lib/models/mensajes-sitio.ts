export const MENSAJE_ERROR_DESCONOCIDO_CMS = 'No se pudo completar la operación. Intente de nuevo.';

export const CODIGOS_ERROR_CMS = {
  conflictoVersion: 'CONFLICTO_VERSION',
  sitioNoEncontrado: 'SITIO_NO_ENCONTRADO',
  subdominioNoDisponible: 'SUBDOMINIO_NO_DISPONIBLE',
} as const;

/** Código de la API → texto en español, para los códigos de las rutas de /v1/cms (spec 83). */
export const MENSAJES_ERROR_CMS: Readonly<Record<string, string>> = {
  PRODUCTO_SIN_SITIO: 'Ese producto no incluye sitio web o su suscripción no está vigente.',
  SUBDOMINIO_INVALIDO: 'Use de 3 a 40 caracteres: minúsculas, dígitos y guiones, sin guion al inicio ni al final.',
  [CODIGOS_ERROR_CMS.subdominioNoDisponible]: 'El subdominio no está disponible.',
  SITIO_YA_EXISTE: 'Ya existe un sitio para ese producto.',
  DOMINIO_INVALIDO: 'Escriba el dominio completo, sin https:// ni rutas, y que no sea de la plataforma.',
  DOMINIO_EN_USO: 'Ese dominio ya lo usa otro sitio.',
  DOMINIO_PROPIO_EXISTENTE: 'El sitio ya tiene un dominio propio. Retírelo antes de agregar otro.',
  TRANSICION_DOMINIO_INVALIDA: 'El dominio ya no está en un estado que permita esa acción. Se recargaron los datos.',
  MARCA_INVALIDA: 'Revise los colores (#rrggbb), la tipografía y los archivos de la marca.',
  [CODIGOS_ERROR_CMS.conflictoVersion]: 'Otro usuario modificó el sitio; recargue.',
  [CODIGOS_ERROR_CMS.sitioNoEncontrado]: 'El sitio no existe.',
  DOMINIO_NO_ENCONTRADO: 'El dominio ya no existe. Se recargaron los datos.',
};

export function mensajeErrorCms(codigo: string): string {
  return MENSAJES_ERROR_CMS[codigo] ?? MENSAJE_ERROR_DESCONOCIDO_CMS;
}

const SEPARADOR_DECIMAL = ',';

/** «2,0:1», con un decimal y coma, como en el canvas. */
export function formatoContraste(contraste: number): string {
  return `${contraste.toFixed(1).replace('.', SEPARADOR_DECIMAL)}:1`;
}

export const MENSAJES_SITIOS_LISTA = {
  titulo: 'Sitio web',
  subtitulo: 'La página pública de cada producto que contrató: su dirección en internet y su marca.',
  producto: 'Producto',
  subdominio: 'Subdominio',
  dominioPropio: 'Dominio propio',
  tipografia: 'Tipografía',
  sinDominioPropio: 'Sin dominio propio',
  crearSitio: 'Crear sitio',
  verSitio: 'Ver sitio',
  sinSitios: 'Su empresa aún no tiene sitio web',
  sinSitiosTexto: 'Cree el sitio de su producto. Queda publicado en un subdominio al momento.',
  sinProductos: 'Ningún producto contratado incluye sitio web',
  sinProductosTexto: 'Cuando contrate un producto con sitio público, podrá crearlo desde aquí.',
  sitioCreado: 'Sitio creado',
} as const;

/** «Cree el sitio de SazónPOS o de PsicoAgenda. …», con los productos disponibles, como en el canvas. */
export function textoSinSitios(nombresProductos: readonly string[]): string {
  if (nombresProductos.length === 0) return MENSAJES_SITIOS_LISTA.sinSitiosTexto;
  return `Cree el sitio de ${nombresProductos.join(' o de ')}. Queda publicado en un subdominio al momento.`;
}

export const MENSAJES_CREAR_SITIO = {
  titulo: 'Crear sitio',
  introduccion: 'Elija la dirección del sitio. La podrá usar al instante; después puede sumar un dominio propio.',
  producto: 'Producto',
  subdominio: 'Subdominio',
  ayudaSubdominio: 'De 3 a 40 caracteres: minúsculas, números y guiones, sin guion al inicio ni al final.',
  disponible: 'Disponible',
  noDisponible: 'El subdominio no está disponible',
  consultando: 'Consultando disponibilidad…',
  quedaraEn: 'Su sitio quedará en',
  crear: 'Crear sitio',
} as const;

export const MENSAJES_MARCA = {
  advertenciaContraste: (contraste: number) =>
    `Contraste ${formatoContraste(contraste)} sobre fondo blanco. Los enlaces y títulos en este color pueden leerse mal; los botones usarán el texto más legible.`,
  primario: 'primario',
  conLogo: 'con logo',
  sinLogo: 'sin logo',
} as const;
