import type { EstadoIncidente } from '../models/estados-incidente';

export const SECCIONES_INCIDENTE = ['datos', 'tenants', 'medidas', 'notificacion', 'alertas'] as const;
export type SeccionIncidente = (typeof SECCIONES_INCIDENTE)[number];
export type SeccionesExpandidas = Readonly<Record<SeccionIncidente, boolean>>;

/** La sección del paso pendiente; un descartado muestra sus datos (el motivo) y un cerrado, su notificación. */
const SECCION_POR_ESTADO: Readonly<Record<EstadoIncidente, SeccionIncidente>> = {
  BORRADOR: 'datos',
  ABIERTO: 'medidas',
  NOTIFICADO: 'notificacion',
  NOTIFICADO_FUERA_DE_PLAZO: 'notificacion',
  DESCARTADO: 'datos',
  CERRADO: 'notificacion',
};

export const NINGUNA_SECCION_EXPANDIDA: SeccionesExpandidas = { datos: false, tenants: false, medidas: false, notificacion: false, alertas: false };

/** Solo la sección del paso pendiente queda abierta; las demás, contraídas con su resumen. */
export function seccionesExpandidasDe(estado: EstadoIncidente): SeccionesExpandidas {
  const pendiente = SECCION_POR_ESTADO[estado];
  return Object.fromEntries(SECCIONES_INCIDENTE.map((seccion) => [seccion, seccion === pendiente])) as Record<SeccionIncidente, boolean>;
}
