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
  vistaActivos: 'Activos (borrador y abierto)',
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
