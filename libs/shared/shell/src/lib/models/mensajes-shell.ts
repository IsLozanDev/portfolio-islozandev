/** Textos del shell en español de Perú. */
export const MENSAJES_SHELL = {
  /** TR-CA-046. */
  sinAccesos: 'No tiene accesos vigentes; contacte a su administrador',
  prohibido: 'No tiene permiso para ver esta página.',
  noEncontrado: 'La página que busca no existe.',
  elijaSucursal: 'Elija su sucursal',
  cargandoSucursales: 'Cargando sus sucursales…',
  errorCargarSucursales: 'No se pudieron cargar sus sucursales. Inténtelo de nuevo.',
  volverAlInicio: 'Volver al inicio',
  inicio: 'Inicio',
  salir: 'Salir',
  marca: 'Vitrina',
  nombreAppPorDefecto: 'Plataforma',
  abrirMenu: 'Abrir menú',
  menuPrincipal: 'Menú principal',
  menuUsuario: 'Menú de usuario',
  sinOpcionesMenu: 'No tiene opciones de menú',
  sucursalActual: 'Sucursal actual',
  errorCambiarSucursal: 'No se pudo cambiar de sucursal. Inténtelo de nuevo.',
  tituloSinConexion: 'Sin conexión',
  sinConexion: 'No se pudo conectar. Revise su conexión.',
  tituloErrorServidor: 'Error del servidor',
  errorServidor: 'Ocurrió un error en el servidor. Inténtelo de nuevo.',
  tituloMfaRequerida: 'Verificación requerida',
  mfaRequerida: 'Esta acción es sensible. Verifique su identidad con el segundo factor y vuelva a intentarlo.',
  ocultarMenu: 'Ocultar menú',
  mostrarMenu: 'Mostrar menú',
  buscarEnMenu: 'Buscar en el menú',
  borrarBusqueda: 'Borrar búsqueda',
  atajoBusqueda: 'Ctrl K',
  ayudaSinResultados: 'Revise cómo lo escribió o pruebe con otra palabra.',
  tema: 'Tema',
  temaSistema: 'Sistema',
  temaClaro: 'Claro',
  temaOscuro: 'Oscuro',
  sesionSoporte: 'Sesión de soporte',
  soloLectura: 'Solo lectura',
  lecturaYEscritura: 'Lectura y escritura',
  salirDeSoporte: 'Salir de soporte',
  salirCorto: 'Salir',
  soporteTermino: 'El acceso de soporte terminó',
  saliDeSoporte: 'Salió de la sesión de soporte',
  errorSalirDeSoporte: 'No se pudo salir de la sesión de soporte. Inténtelo de nuevo.',
  tareasEnCurso: 'Tareas en curso',
  enCola: 'En cola',
  verTarea: 'Ver detalle',
  avisoAlTerminar: 'Al terminar, verá un aviso.',
} as const;

/** Anuncio del número de resultados de la búsqueda en el menú. */
export function mensajeResultadosMenu(cantidad: number): string {
  return cantidad === 1 ? '1 opción' : `${cantidad} opciones`;
}

export function mensajeSinResultadosMenu(consulta: string): string {
  return `Ninguna opción coincide con «${consulta}»`;
}

/** Enlace de la barra tras una entrada profunda desde otra app (U-06). */
export function mensajeVolverA(nombreApp: string): string {
  return `Volver a ${nombreApp}`;
}

/** Toast tras cambiar de sucursal desde el encabezado (TR-CA-045). */
export function mensajeAhoraTrabajaEn(sucursal: string): string {
  return `Ahora trabaja en ${sucursal}`;
}

export function mensajeTicketSoporte(ticket: string): string {
  return `Ticket ${ticket}`;
}

/** Hora de fin del banner de soporte, ya en hora de Lima. */
export function mensajeTerminaA(hora: string): string {
  return `Termina a las ${hora}`;
}

/** Lo que oye el lector de pantalla junto a la insignia numérica de una opción del menú. */
export function mensajeInsigniaMenu(cantidad: number): string {
  return cantidad === 1 ? '1 pendiente' : `${cantidad} pendientes`;
}

/** Texto accesible del indicador de la barra; se anuncia cuando cambia la cantidad. */
export function mensajeTareasEnCurso(cantidad: number): string {
  return `Tareas en curso: ${cantidad}`;
}

export function mensajeAvancePorcentaje(avance: number): string {
  return `${avance} %`;
}
