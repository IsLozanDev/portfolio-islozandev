export const CODIGOS_ERROR_PAGINA = {
  slugEnUso: 'SLUG_EN_USO',
  bloqueInvalido: 'BLOQUE_INVALIDO',
  paginaDemasiadoGrande: 'PAGINA_DEMASIADO_GRANDE',
  paginaNoEncontrada: 'PAGINA_NO_ENCONTRADA',
} as const;

/** Código de la API → texto en español, para las rutas de páginas de /v1/cms (spec 84). */
export const MENSAJES_ERROR_PAGINA: Readonly<Record<string, string>> = {
  SLUG_INVALIDO: 'Use minúsculas y dígitos separados por un guion, sin guion al inicio ni al final.',
  [CODIGOS_ERROR_PAGINA.slugEnUso]: 'El slug ya está en uso en este sitio',
  SLUG_FIJO: 'El slug no cambia después de publicar.',
  [CODIGOS_ERROR_PAGINA.bloqueInvalido]: 'Revise el bloque marcado.',
  [CODIGOS_ERROR_PAGINA.paginaDemasiadoGrande]: 'La página es demasiado grande.',
  PAGINA_SIN_BLOQUES: 'Agregue al menos un bloque antes de publicar.',
  LIMITE_PAGINAS: 'El sitio ya tiene el máximo de 200 páginas.',
  PAGINA_ES_PORTADA: 'Es la portada del sitio: marque otra página como portada antes.',
  PAGINA_NO_PUBLICADA: 'La página no está publicada. Se recargaron los datos.',
  PAGINA_YA_PUBLICADA: 'La página ya se publicó: despublíquela en vez de eliminarla.',
  SIN_BORRADOR: 'La página no tiene borrador. Se recargaron los datos.',
  [CODIGOS_ERROR_PAGINA.paginaNoEncontrada]: 'La página ya no existe.',
};

/** El conflicto de versión de una página: el mismo código que el del sitio, con otro texto. */
export const MENSAJE_CONFLICTO_PAGINA = 'Otro usuario modificó la página; recargue';

export const MENSAJES_PAGINAS_LISTA = {
  titulo: 'Páginas',
  subtitulo: 'El contenido de su sitio web. Cada página se arma con bloques y se publica cuando usted decide.',
  sitio: 'Sitio',
  buscar: 'Buscar por título o slug',
  estado: 'Estado',
  columnaTitulo: 'Título',
  columnaSlug: 'Slug',
  columnaEstado: 'Estado',
  columnaPublicada: 'Publicada el',
  columnaActualizada: 'Actualizada el',
  sinPublicar: 'Sin publicar',
  crearPagina: 'Crear página',
  acciones: 'Acciones',
  abrir: 'Abrir',
  publicar: 'Publicar',
  despublicar: 'Despublicar',
  marcarPortada: 'Marcar como portada',
  eliminar: 'Eliminar',
  sinCoincidencias: 'Ninguna página coincide con los filtros.',
  sinSitios: 'Primero cree el sitio web',
  sinSitiosTexto: 'Las páginas viven dentro de un sitio. Cree el sitio de su producto y vuelva aquí.',
  irASitio: 'Ir a «Sitio y dominio»',
  sinPaginas: 'Este sitio aún no tiene páginas',
  nota: 'La portada es la que se ve al entrar al sitio; no se despublica ni se elimina mientras lo sea.',
  publicada: 'Página publicada',
  despublicada: 'Página despublicada',
  portadaMarcada: 'Portada cambiada',
  eliminada: 'Página eliminada',
} as const;

/** «Cree la primera. Será la portada: lo que se ve al entrar a donlucho.sazonpos.pe.» */
export function textoSinPaginas(host: string): string {
  return `Cree la primera. Será la portada: lo que se ve al entrar a ${host}.`;
}

export function textoTotalPaginas(total: number): string {
  return total === 1 ? '1 página.' : `${total} páginas.`;
}

export const MENSAJES_CONFIRMAR_PAGINA = {
  publicarTitulo: (titulo: string) => `¿Publicar «${titulo}»?`,
  publicarTexto: 'La página quedará visible en el sitio.',
  despublicarTitulo: (titulo: string) => `¿Despublicar «${titulo}»?`,
  despublicarTexto: 'Deja de verse en el sitio. Puede volver a publicarla cuando quiera.',
  eliminarTitulo: (titulo: string) => `¿Eliminar «${titulo}»?`,
  eliminarTexto: 'Se borran la página y su borrador. No se puede deshacer.',
} as const;

export const MENSAJES_CREAR_PAGINA = {
  titulo: 'Crear página',
  introduccion: 'Póngale un título y revise su dirección. La página nace como borrador: nadie la ve hasta que la publique.',
  campoTitulo: 'Título',
  ayudaTitulo: 'De 3 a 120 caracteres.',
  campoSlug: 'Slug',
  ayudaSlug: 'Se propone desde el título. Minúsculas, números y guiones. Después de publicar ya no se puede cambiar.',
  quedaraEn: 'La página quedará en',
  crear: 'Crear página',
} as const;

/** Texto bajo el campo slug, por motivo de `validarSlug` o por la API. */
export const MENSAJES_SLUG: Readonly<Record<string, string>> = {
  requerido: 'Escriba el slug.',
  longitud: 'Use como máximo 80 caracteres.',
  formato: 'Solo minúsculas sin tildes, números y guiones; sin guion al inicio ni al final.',
  reservado: 'Ese slug está reservado para el sitio.',
  enUso: 'El slug ya está en uso en este sitio',
};

export const MENSAJES_EDITOR_PAGINA = {
  volver: 'Páginas',
  campoTitulo: 'Título',
  ayudaTitulo: 'Se muestra en la pestaña del navegador. De 3 a 120 caracteres.',
  campoSlug: 'Slug',
  ayudaSlugEditable: 'Minúsculas, números y guiones. Después de publicar ya no se puede cambiar.',
  ayudaSlugFijo: 'El slug no cambia después de publicar.',
  cambiosSinGuardar: 'Cambios sin guardar',
  guardar: 'Guardar borrador',
  descartarCambios: 'Descartar cambios',
  publicar: 'Publicar',
  masAcciones: 'Más acciones',
  descartarBorrador: 'Descartar borrador',
  despublicar: 'Despublicar',
  recargar: 'Recargar',
  soloLectura: 'Solo puede ver esta página: editarla requiere el permiso de edición de páginas.',
  guardado: 'Borrador guardado',
  publicada: 'Página publicada',
  borradorDescartado: 'Borrador descartado',
  despublicada: 'Página despublicada',
} as const;

/** «Por ser la portada, también se ve en donlucho.sazonpos.pe.» */
export function textoSlugDePortada(host: string): string {
  return `Por ser la portada, también se ve en ${host}.`;
}

/** «No se guardó el borrador: el bloque 6 (Galería) tiene un error. Corríjalo y vuelva a guardar.» */
export function textoBloqueInvalido(posicion: number, nombre: string): string {
  return `No se guardó el borrador: el bloque ${posicion} (${nombre}) tiene un error. Corríjalo y vuelva a guardar.`;
}

export const MENSAJES_CONFIRMAR_EDITOR = {
  descartarBorradorTitulo: '¿Descartar el borrador?',
  descartarBorradorTexto: 'Se borran los cambios guardados que no se publicaron y la página vuelve a lo publicado.',
} as const;

export const MENSAJES_LISTA_BLOQUES = {
  titulo: 'Bloques',
  delProducto: 'Del producto',
  conAnimacion: 'Con animación',
  arrastrar: 'Arrastrar',
  subir: 'Subir',
  bajar: 'Bajar',
  editar: 'Editar',
  quitar: 'Quitar',
  agregar: 'Agregar bloque',
  sinBloques: 'Agregue el primer bloque',
  sinBloquesTexto: 'Una página se arma con bloques: un encabezado, texto, una galería, un mapa…',
} as const;

/** «12 de 30 bloques» */
export function textoCuentaBloques(cantidad: number, maximo: number): string {
  return `${cantidad} de ${maximo} bloques`;
}

export const MENSAJES_PANEL_BLOQUE = {
  agregarTitulo: 'Agregar bloque',
  introduccionTipos: 'Elija qué quiere mostrar. Después completa su contenido; el bloque se suma al final de la página.',
  delProducto: 'Del producto',
  descripcionDinamico: 'Se completa con los datos del producto.',
  aceptar: 'Aceptar',
  cancelar: 'Cancelar',
} as const;

export const MENSAJES_APARIENCIA = {
  titulo: 'Apariencia',
  fondo: 'Fondo',
  muestras: { ninguno: 'Ninguno', suave: 'Suave', primario: 'Primario', secundario: 'Secundario', otro: 'Otro' },
  color: 'Color',
  elegirColor: 'Elegir el color del fondo',
  ayudaColor: 'El texto de la sección será blanco o negro, el que más contraste dé.',
  ayudaTipo: (muestra: string) => `Si no elige otro, este bloque usa «${muestra}». Los colores son los de la marca del sitio.`,
} as const;

export const MENSAJES_CAMPO_ANCLA = {
  etiqueta: 'Ancla (opcional)',
  ayuda: 'Para enlazar esta sección desde el menú del sitio, por ejemplo carta.',
  formato: 'Use minúsculas, números y guiones, sin espacios ni guion al inicio o al final.',
  repetida: (ancla: string) => `Otro bloque de esta página ya usa #${ancla}.`,
} as const;

export const MENSAJES_FORMULARIO_BLOQUE = {
  titulo: 'Título',
  tituloOpcional: 'Título (opcional)',
  subtitulo: 'Subtítulo (opcional)',
  cuerpo: 'Texto',
  ayudaMarkdown: 'Admite Markdown: **negrita**, *cursiva*, listas, enlaces y títulos con ##.',
  imagen: 'Imagen',
  imagenOpcional: 'Imagen (opcional)',
  textoAlternativo: 'Texto alternativo',
  ayudaTextoAlternativo: 'Describe la imagen para quien no puede verla. Obligatorio.',
  quitarImagen: 'Quitar la imagen',
  cambiarImagen: 'Cambiar',
  sinUrl: 'Imagen subida',
  boton: 'Botón',
  botonOpcional: 'Botón (opcional)',
  textoBoton: 'Texto del botón',
  enlace: 'Enlace',
  ayudaEnlace: 'Una página del sitio (/carta), https://, mailto: o tel:.',
  imagenes: 'Imágenes',
  leyenda: 'Leyenda (opcional)',
  agregarImagen: 'Agregar imagen',
  servicios: 'Servicios',
  nombreServicio: 'Nombre',
  servicio: 'Servicio',
  descripcion: 'Descripción (opcional)',
  precio: 'Precio (opcional)',
  agregarServicio: 'Agregar servicio',
  testimonios: 'Testimonios',
  testimonio: 'Testimonio',
  autor: 'Autor',
  cargo: 'Cargo (opcional)',
  cita: 'Cita',
  foto: 'Foto (opcional)',
  agregarTestimonio: 'Agregar testimonio',
  direccion: 'Dirección',
  latitud: 'Latitud',
  longitud: 'Longitud',
  zoom: 'Zoom',
  ayudaMapa: 'Haga clic en el mapa para marcar el local. Puede arrastrar el marcador o escribir las coordenadas.',
  etiquetaSelectorMapa: 'Mapa: elija la ubicación del local',
  textoLlamada: 'Texto (opcional)',
  subir: 'Subir',
  bajar: 'Bajar',
  quitar: 'Quitar',
  animacion: 'Animación',
  disposicion: 'Disposición',
  frases: 'Frases',
  frase: 'Frase',
  agregarFrase: 'Agregar frase',
  antetitulo: 'Antetítulo (opcional)',
  imagenBase: 'Imagen base',
  capas: 'Capas, en el orden en que caen',
  capa: 'Capa',
  textoCapa: 'Texto (opcional)',
  agregarCapa: 'Agregar capa',
  ayudaSecuencia:
    'La sección queda fija mientras el visitante se desplaza; cada tramo suma una capa sobre la imagen base. Use imágenes del mismo tamaño, con fondo transparente (PNG o WebP). Recomendado: 1000 × 1000 px.',
  minimoFrases: 'Use al menos 2 frases.',
  minimoCapas: 'Use al menos 2 capas.',
  noEditable: 'Este campo no se puede editar aquí',
} as const;

/** «Ubicar en el mapa» del bloque «Mapa» (84h). */
export const MENSAJES_BUSQUEDA_UBICACION = {
  ubicar: 'Ubicar en el mapa',
  buscando: 'Buscando…',
  resultados: 'Lugares encontrados',
  sinResultados: 'No encontramos esa dirección. Pruebe con la calle y el distrito, o marque el local en el mapa.',
  limitada: 'Hay muchas búsquedas en este momento. Intente de nuevo en unos segundos.',
  noDisponible: 'La búsqueda no está disponible ahora. Marque el local en el mapa.',
} as const;

/** «3 lugares coinciden. Elija el del local:» */
export function textoLugaresEncontrados(cantidad: number): string {
  return `${cantidad} lugares coinciden. Elija el del local:`;
}

/** Los errores propios de los formularios de bloque; el resto los redacta `mensajeDeValidacion`. */
export const MENSAJES_VALIDACION_BLOQUE: Readonly<Record<string, string>> = {
  enlace: 'Use una ruta del sitio (/carta), https://, mailto: o tel:.',
  sinHtml: 'No use etiquetas HTML: el formato va con Markdown.',
  entero: 'Use un número entero.',
  imagenesLateral: 'Con disposición lateral use al menos 3 imágenes.',
};

/** «Imágenes · 4 de 24» */
export function textoCuentaLista(titulo: string, cantidad: number, maximo: number): string {
  return `${titulo} · ${cantidad} de ${maximo}`;
}

export const MENSAJES_VISTA_PREVIA = {
  marcoTitulo: 'Cabecera y pie del sitio.',
  marcoAviso: 'Es el mismo en todas las páginas; se edita en Sitio web › Cabecera y pie.',
  titulo: 'Vista previa',
  ancho: 'Ancho de la vista previa',
  escritorio: 'Escritorio',
  movil: 'Móvil',
  nota: 'Vista previa del contenido; los bloques del producto se completan en el sitio publicado. Los mapas no se arrastran aquí.',
  movimiento: 'Movimiento',
  sinSoporteMovimiento: 'Este navegador no muestra el movimiento; sus visitantes con navegador compatible sí lo verán.',
  pestanas: 'Partes del editor',
  contenido: 'Contenido',
} as const;
