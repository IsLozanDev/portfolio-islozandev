/** Sensible (aal2) y solo para el tenant operador (spec 63). */
export const PERMISO_GESTIONAR_INCIDENTES = 'plat.incidente.gestionar';

export const MENSAJE_ERROR_DESCONOCIDO = 'No se pudo completar la acción. Inténtelo de nuevo.';
export const MENSAJE_CONFLICTO_INCIDENTE = 'Otro operador cambió este incidente. Se cargó la versión actual.';

/** Textos del chip de plazo (spec 66). */
export const MENSAJES_PLAZO = {
  sinPlazo: 'Sin plazo',
  ayudaSinPlazo: 'El plazo de 48 h corre desde que se confirma',
  enPlazo: 'En plazo',
  fueraDePlazo: 'Fuera de plazo',
} as const;

export const textoQuedanHoras = (horas: number): string => `Quedan ${horas} h`;
export const textoVencidoHace = (horas: number): string => `Vencido hace ${horas} h`;

/** Textos de la lista de incidentes (spec 66). */
export const MENSAJES_LISTA_INCIDENTES = {
  titulo: 'Incidentes de datos',
  registrar: 'Registrar incidente',
  sinIncidentes: 'No hay incidentes con este filtro',
  verDetalle: 'Ver incidente',
  filtroEstado: 'Estado',
  vistaActivos: 'Activos',
  vistaTodos: 'Todos',
} as const;

export const COLUMNAS_INCIDENTES = {
  codigo: 'Código',
  estado: 'Estado',
  origen: 'Origen',
  fechaConocimiento: 'Conocido el',
  plazo: 'Plazo',
  tenantsAfectados: 'Tenants afectados',
  creadoEn: 'Registrado el',
} as const;

export const SIN_DATO = '—';

/** Textos del detalle de un incidente (spec 66). */
export const MENSAJES_DETALLE_INCIDENTE = {
  volver: 'Volver a incidentes',
  avisoIntegridad: 'Creado por la verificación de integridad. Confirma si afectó datos personales o descártalo.',
  seccionDatos: 'Datos del incidente',
  seccionTenants: 'Tenants afectados',
  seccionMedidas: 'Medidas',
  seccionNotificacion: 'Notificación a la ANPD',
  seccionAlertas: 'Alertas emitidas',
  fechaConocimiento: 'Fecha de conocimiento',
  venceEn: 'Vence el',
  descripcion: 'Descripción',
  categorias: 'Categorías de datos',
  titulares: 'Titulares estimados',
  motivoDescarte: 'Motivo del descarte',
  razonSocial: 'Razón social',
  ruc: 'RUC',
  tenantInexistente: 'Tenant que ya no existe',
  sinMedidas: 'Sin medidas registradas',
  notificadoEn: 'Notificado el',
  justificacionTardia: 'Justificación de la demora',
  pendienteNotificar: 'Pendiente de notificar',
  sinNotificar: 'No se notificó',
  sinAlertas: 'Sin alertas emitidas',
  umbral: 'Umbral',
  emitidaEn: 'Emitida el',
  confirmar: 'Confirmar',
  descartar: 'Descartar',
  actualizarMedidas: 'Actualizar medidas',
  notificarAnpd: 'Registrar notificación ANPD',
  cerrar: 'Cerrar',
  descargarInforme: 'Descargar informe',
} as const;

export const textoUmbralAlerta = (horas: number): string => `${horas} h`;
export const textoResumenTenants = (cantidad: number, nombres: string): string => `${cantidad} ${cantidad === 1 ? 'tenant' : 'tenants'}: ${nombres}`;
export const textoResumenAlertas = (umbrales: string): string => `Umbrales: ${umbrales}`;
export const textoResumenTitulares = (titulares: number): string => `${titulares} titulares estimados`;
export const textoConocidoEl = (fecha: string): string => `Conocido el ${fecha}`;

/** Textos de los paneles y confirmaciones de las acciones (spec 66). */
export const MENSAJES_ACCIONES_INCIDENTE = {
  tituloRegistrar: 'Registrar incidente',
  tituloConfirmar: 'Confirmar incidente',
  tituloDescartar: 'Descartar borrador',
  tituloMedidas: 'Actualizar medidas',
  tituloNotificacion: 'Registrar notificación a la ANPD',
  fechaConocimiento: 'Fecha de conocimiento',
  horaConocimiento: 'Hora',
  ayudaConocimiento: 'Hora de Perú. Desde aquí corren las 48 h para notificar a la ANPD.',
  descripcion: 'Descripción',
  tenants: 'Tenants afectados',
  buscarTenant: 'Escriba el nombre o el código del tenant',
  sinTenants: 'Ningún tenant coincide',
  quitar: 'Quitar',
  categorias: 'Categorías de datos',
  ayudaCategorias: 'Elija una sugerencia o escriba otra y pulse Enter',
  titulares: 'Titulares estimados',
  medidas: 'Medidas adoptadas',
  motivo: 'Motivo del descarte',
  ayudaMotivo: 'Por qué la rotura no afectó datos personales',
  fechaNotificacion: 'Fecha de notificación',
  horaNotificacion: 'Hora',
  ayudaNotificacion: 'Hora de Perú en que se presentó a la ANPD.',
  justificacion: 'Justificación de la demora',
  avisoTardia: 'La notificación pasa el plazo de 48 h: el incidente quedará como notificado fuera de plazo.',
  registrar: 'Registrar',
  confirmar: 'Confirmar',
  descartar: 'Descartar',
  guardar: 'Guardar',
  notificar: 'Registrar notificación',
  confirmarNotificacion: '¿Registrar la notificación a la ANPD?',
  textoConfirmarNotificacion: 'Queda en la auditoría y ya no se puede cambiar.',
  confirmarCierre: '¿Cerrar el incidente?',
  textoConfirmarCierre: 'Un incidente cerrado ya no admite cambios; el informe se puede seguir descargando.',
  conflicto: 'Otro operador cambió este incidente',
  noSePudoCerrar: 'No se pudo cerrar el incidente',
  noSePudoDescargar: 'No se pudo descargar el informe',
} as const;

/** Errores locales de los formularios, antes de ir a la API. */
export const MENSAJES_VALIDACION_INCIDENTE = {
  fechaFutura: 'La fecha y hora no pueden ser futuras.',
  anteriorAlConocimiento: 'No puede ser anterior a la fecha de conocimiento.',
  sinTenants: 'Elija al menos un tenant de la lista.',
  justificacionTardia: 'Explique por qué se notificó después del plazo.',
} as const;
