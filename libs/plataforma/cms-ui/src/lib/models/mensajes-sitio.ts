import { MENSAJES_ERROR_PAGINA } from './mensajes-pagina';

export const MENSAJE_ERROR_DESCONOCIDO_CMS = 'No se pudo completar la operación. Intente de nuevo.';

export const CODIGOS_ERROR_CMS = {
  conflictoVersion: 'CONFLICTO_VERSION',
  sitioNoEncontrado: 'SITIO_NO_ENCONTRADO',
  subdominioNoDisponible: 'SUBDOMINIO_NO_DISPONIBLE',
  transicionDominioInvalida: 'TRANSICION_DOMINIO_INVALIDA',
  dominioNoEncontrado: 'DOMINIO_NO_ENCONTRADO',
} as const;

/** Código de la API → texto en español, para los códigos de las rutas de /v1/cms (specs 83 y 84). */
export const MENSAJES_ERROR_CMS: Readonly<Record<string, string>> = {
  ...MENSAJES_ERROR_PAGINA,
  PRODUCTO_SIN_SITIO: 'Ese producto no incluye sitio web o su suscripción no está vigente.',
  SUBDOMINIO_INVALIDO: 'Use de 3 a 40 caracteres: minúsculas, dígitos y guiones, sin guion al inicio ni al final.',
  [CODIGOS_ERROR_CMS.subdominioNoDisponible]: 'El subdominio no está disponible.',
  SITIO_YA_EXISTE: 'Ya existe un sitio para ese producto.',
  DOMINIO_INVALIDO: 'Escriba el dominio completo, sin https:// ni rutas, y que no sea de la plataforma.',
  DOMINIO_EN_USO: 'Ese dominio ya lo usa otro sitio.',
  DOMINIO_PROPIO_EXISTENTE: 'El sitio ya tiene un dominio propio. Retírelo antes de agregar otro.',
  [CODIGOS_ERROR_CMS.transicionDominioInvalida]: 'El dominio ya no está en un estado que permita esa acción. Se recargaron los datos.',
  MARCA_INVALIDA: 'Revise los colores (#rrggbb), la tipografía y los archivos de la marca.',
  MARCO_INVALIDO: 'Revise el campo marcado de la cabecera y el pie.',
  [CODIGOS_ERROR_CMS.conflictoVersion]: 'Otro usuario modificó el sitio; recargue.',
  [CODIGOS_ERROR_CMS.sitioNoEncontrado]: 'El sitio no existe.',
  [CODIGOS_ERROR_CMS.dominioNoEncontrado]: 'El dominio ya no existe. Se recargaron los datos.',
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

export const MENSAJES_SITIO_DETALLE = {
  volver: 'Sitio web',
  titulo: (productoNombre: string) => `Sitio de ${productoNombre}`,
  soloLectura: 'Está viendo el sitio en solo lectura. Para cambiar la dirección o la marca necesita el permiso de configurar el sitio.',
  direcciones: 'Direcciones',
  marca: 'Marca',
  marco: 'Cabecera y pie',
  sinLibro: 'Sin libro de reclamaciones',
} as const;

export const MENSAJES_MARCO = {
  introduccion: 'Se muestran en todas las páginas del sitio. Los campos vacíos no aparecen.',
  nombre: 'Nombre del sitio',
  ayudaNombre: 'Va junto al logo en la cabecera y en grande al pie.',
  frase: 'Frase',
  navegacion: 'Navegación',
  ayudaNavegacion: 'Los enlaces de la cabecera, en este orden. Cada uno lleva a una página o baja a una sección con ancla.',
  pagina: 'Página',
  seccion: 'Sección',
  todaLaPagina: 'Toda la página',
  textoEnlace: 'Texto del enlace',
  enlace: (numero: number) => `el enlace ${numero}`,
  arrastrar: 'Arrastrar',
  agregarEnlace: 'Agregar enlace',
  sinAnclas: 'Esta página no tiene secciones con ancla; se agregan en el editor de páginas.',
  noPublicada: 'No se muestra hasta publicarla.',
  anclaInexistente: 'Esta sección ya no existe en la página.',
  contacto: 'Contacto',
  direccion: 'Dirección',
  telefono: 'Teléfono',
  whatsapp: 'WhatsApp',
  ayudaWhatsapp: 'Celular de 9 dígitos. Abre una conversación al tocarlo.',
  correo: 'Correo',
  horario: 'Horario',
  dias: 'Días',
  horas: 'Horas',
  fila: (numero: number) => `la fila ${numero}`,
  quitar: 'Quitar',
  agregarFila: 'Agregar fila',
  razonSocial: 'Razón social y RUC',
  ayudaRazonSocial: 'Va en la franja legal, después de ©.',
  redes: 'Redes sociales',
  facebook: 'Facebook',
  instagram: 'Instagram',
  tiktok: 'TikTok',
  legales: 'Enlaces legales',
  libroReclamaciones: 'Libro de reclamaciones',
  ayudaLibro: 'Obligatorio si vende al público.',
  privacidad: 'Política de privacidad',
  terminos: 'Términos',
  sinEnlace: 'Sin enlace',
  otraDireccion: 'Otra dirección',
  direccionDe: (etiqueta: string) => `Dirección de ${etiqueta.toLowerCase()}`,
  ayudaUrl: 'Empieza con https://.',
  vistaPrevia: 'Vista previa',
  descripcionPrevia: 'Vista previa del pie de página',
  notaPrevia: 'Vista aproximada con la marca actual. «El sitio» repite la navegación publicada.',
  guardarCambios: 'Guardar cambios',
  descartar: 'Descartar',
  recargar: 'Recargar',
  marcoGuardado: 'Cabecera y pie guardados',
} as const;

/** Errores propios de los campos del marco; los demás los redacta `shared/ui`. */
export const MENSAJES_VALIDACION_MARCO: Readonly<Record<string, string>> = {
  whatsapp: 'Use un celular de 9 dígitos que empiece en 9.',
  red: 'Use la dirección https:// de la red.',
  https: 'Use una dirección que empiece con https://.',
  servidor: 'Revise este campo.',
};

export const MENSAJES_DIRECCIONES = {
  subdominio: 'Subdominio',
  certificadoPlataforma: 'El certificado lo pone la plataforma.',
  dominioPropio: 'Dominio propio',
  usePropio: 'Use su propio dominio',
  usePropioTexto: 'Le diremos qué registros crear en su proveedor de dominio.',
  agregarPropio: 'Agregar dominio propio',
  verificandoDesde: 'Verificando desde',
  ultimaVerificacion: 'Última verificación',
  plazoHasta: 'Plazo hasta',
  plazoVencido: 'Plazo vencido',
  sinVerificar: 'Aún no',
  crearRegistros: 'Cree estos registros en el proveedor de su dominio.',
  verificamosCada: 'Verificamos cada 10 minutos durante 72 horas.',
  mientrasTanto: 'Mientras tanto el sitio sigue en el subdominio.',
  reintentar: 'Revise los registros y pulse «Verificar ahora»: el plazo vuelve a 72 horas.',
  activo: (host: string) => `El sitio responde en ${host} con certificado.`,
  dejeRegistros: 'Deje los registros DNS como están.',
  registrosACrear: 'Registros DNS a crear',
  tipo: 'Tipo',
  nombre: 'Nombre',
  valor: 'Valor',
  copiar: (texto: string) => `Copiar ${texto}`,
  valorDel: (tipoRegistro: string) => `el valor del ${tipoRegistro}`,
  copiado: 'Copiado',
  noSeCopio: 'No se pudo copiar. Selecciónelo y cópielo a mano.',
  verificarAhora: 'Verificar ahora',
  retirar: 'Retirar dominio',
  tituloRetirar: '¿Retirar el dominio?',
  textoRetirar: (host: string, subdominio: string) =>
    `${host} dejará de mostrar el sitio. El subdominio ${subdominio} sigue activo, y podrá agregar el dominio otra vez.`,
  dominioRetirado: 'Dominio retirado',
} as const;

export const MENSAJES_DOMINIO_PROPIO = {
  titulo: 'Agregar dominio propio',
  dominio: 'Dominio',
  ayuda: (dominioBase: string) => `El dominio completo, sin https:// ni barras. No puede terminar en ${dominioBase}.`,
  formatoInvalido: 'Escriba el dominio completo, por ejemplo www.sudominio.pe, sin https:// ni barras.',
  queSigue: 'Qué sigue',
  pasos: [
    'Le mostramos dos registros DNS: un CNAME y un TXT.',
    'Los crea en el proveedor donde compró el dominio.',
    'Verificamos cada 10 minutos, hasta 72 horas, y activamos el certificado.',
  ],
  mientrasTanto: 'Mientras tanto el sitio sigue en',
  agregar: 'Agregar dominio',
} as const;

export const MENSAJES_MARCA = {
  advertenciaContraste: (contraste: number) =>
    `Contraste ${formatoContraste(contraste)} sobre fondo blanco. Los enlaces y títulos en este color pueden leerse mal; los botones usarán el texto más legible.`,
  ayudaPrimario: (contraste: number) => `Enlaces, títulos y botones. Contraste ${formatoContraste(contraste)} sobre fondo blanco.`,
  primario: 'primario',
  conLogo: 'con logo',
  sinLogo: 'sin logo',
  logo: 'Logo',
  ayudaLogo: 'SVG o PNG, hasta 1 MB. Va en el encabezado del sitio.',
  favicon: 'Favicon',
  ayudaFavicon: 'PNG, ICO o SVG, hasta 256 KB. Se ve en la pestaña del navegador.',
  quitar: 'Quitar',
  sinArchivo: 'Sin archivo',
  archivoPendiente: 'Sin guardar',
  archivoPorQuitar: 'Se quitará al guardar',
  colorPrimario: 'Color primario',
  elegirPrimario: 'Elegir el color primario',
  colorSecundario: 'Color secundario',
  elegirSecundario: 'Elegir el color secundario',
  ayudaSecundario: 'Franjas y fondos. El texto encima se elige solo.',
  colorInvalido: 'Use el formato #rrggbb, por ejemplo #0f766e.',
  tipografia: 'Tipografía',
  contrasteBajo: 'Contraste bajo',
  guardarCambios: 'Guardar cambios',
  descartar: 'Descartar',
  marcaGuardada: 'Marca guardada',
  recargar: 'Recargar',
  advertenciaApi: 'Se guardó con una advertencia',
} as const;

/** Textos de muestra de la vista previa: genéricos, sirven a cualquier producto. */
export const MENSAJES_VISTA_PREVIA = {
  etiqueta: 'Vista previa',
  descripcion: 'Vista previa del sitio con la marca elegida',
  nombre: 'Su empresa',
  enlaces: ['Inicio', 'Servicios', 'Contacto'],
  titulo: 'Bienvenidos a nuestro sitio',
  texto: 'Así se verán los títulos, los enlaces y los botones con los colores y la tipografía que elija.',
  boton: 'Contáctenos',
  enlace: 'Ver más',
  franja: 'Atendemos de lunes a sábado',
  nota: 'Vista aproximada; el sitio real puede verse distinto.',
} as const;
