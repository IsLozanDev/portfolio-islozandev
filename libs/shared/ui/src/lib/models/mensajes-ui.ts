/** Textos por defecto de los componentes y avisos de `shared/ui`, en español de Perú. */
export const MENSAJES_UI = {
  aceptar: 'Aceptar',
  cancelar: 'Cancelar',
  cerrar: 'Cerrar',
  eliminar: 'Eliminar',
  motivo: 'Motivo',
  motivoMuyCorto: (longitudMinima: number) => `Ingrese un motivo de al menos ${longitudMinima} caracteres.`,
  motivoMuyLargo: (longitudMaxima: number) => `El motivo admite hasta ${longitudMaxima} caracteres.`,
  cargando: 'Cargando…',
  guardar: 'Guardar',
  guardando: 'Guardando',
  sinRegistros: 'No hay registros.',
  acciones: 'Acciones',
  anchoColumna: (titulo: string) => `Ancho de la columna ${titulo}`,
  anchoEnPixeles: (ancho: number) => `${ancho} píxeles`,
  buscar: 'Buscar',
  limpiar: 'Limpiar',
  todos: 'Todos',
  filasPorPagina: 'Filas por página',
  primeraPagina: 'Primera página',
  paginaAnterior: 'Página anterior',
  paginaSiguiente: 'Página siguiente',
  ultimaPagina: 'Última página',
  expandirTodo: 'Expandir todo',
  contraerTodo: 'Contraer todo',
  expandirSeccion: (titulo: string) => `Expandir sección ${titulo}`,
  contraerSeccion: (titulo: string) => `Contraer sección ${titulo}`,
} as const;

/** Confirmación de `cambiosSinGuardarGuard` (spec 47). */
export const MENSAJES_CAMBIOS_SIN_GUARDAR = {
  titulo: '¿Salir sin guardar?',
  texto: 'Se perderán los cambios que no guardó.',
  salir: 'Salir sin guardar',
  seguir: 'Seguir editando',
} as const;
