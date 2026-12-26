export const MENSAJE_ERROR_DESCONOCIDO = 'No se pudo completar la acción. Inténtelo de nuevo.';
export const MENSAJE_SOLICITUD_CAMBIADA = 'La solicitud cambió. Se cargó la versión actual.';

/** Textos del chip de plazo (spec 67). */
export const MENSAJES_PLAZO_ARCO = {
  vencida: 'Vencida',
  venceHoy: 'Vence hoy',
  enPlazo: 'En plazo',
  fueraDePlazo: 'Fuera de plazo',
  prorrogada: 'Prorrogada',
} as const;

export const textoQuedanDiasHabiles = (dias: number): string => (dias === 1 ? 'Queda 1 día hábil' : `Quedan ${dias} días hábiles`);

export const TITULOS_ARCO = {
  bandeja: 'Solicitudes ARCO',
  registro: 'Registrar solicitud ARCO',
  detalle: 'Solicitud ARCO',
} as const;

export const SIN_DATO = '—';

/** Textos de la bandeja (spec 67). */
export const MENSAJES_BANDEJA_ARCO = {
  registrar: 'Registrar solicitud',
  verDetalle: 'Ver solicitud',
  sinSolicitudes: 'No hay solicitudes con este filtro',
  filtroEstado: 'Estado',
  filtroDerecho: 'Derecho',
  vistaAbiertas: 'Abiertas',
  vistaTodas: 'Todas',
  todos: 'Todos',
  soloVencidas: 'Solo vencidas',
} as const;

export const COLUMNAS_BANDEJA_ARCO = {
  numero: 'Número',
  derecho: 'Derecho',
  titular: 'Titular',
  canal: 'Canal',
  estado: 'Estado',
  recibidaEn: 'Recibida',
  plazo: 'Plazo',
  venceEn: 'Vence',
} as const;

export const textoTitular = (nombre: string, tipoDocumento: string, numeroDocumento: string): string => `${nombre} · ${tipoDocumento} ${numeroDocumento}`;
