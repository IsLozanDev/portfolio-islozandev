import { vi } from 'vitest';
import {
  aSolicitudArcoDetalle,
  aSolicitudArcoListada,
  type PaginaSolicitudesArco,
  type SolicitudArcoDetalle,
  type SolicitudArcoListada,
  type SolicitudArcoRegistrada,
} from '../lib/models/solicitud-arco';
import type { ArcoCliente } from '../lib/services/arco.cliente';
import { detalleDePrueba, filaDePrueba } from './solicitudes-de-prueba';

export const solicitudListada = (cambios: Parameters<typeof filaDePrueba>[0] = {}): SolicitudArcoListada => aSolicitudArcoListada(filaDePrueba(cambios));
export const solicitudDetalle = (cambios: Parameters<typeof detalleDePrueba>[0] = {}): SolicitudArcoDetalle => aSolicitudArcoDetalle(detalleDePrueba(cambios));

/** Doble de `ArcoCliente` con cada método como `vi.fn`. */
export class DobleArcoCliente implements Pick<ArcoCliente, keyof ArcoCliente> {
  listar = vi.fn(async (): Promise<PaginaSolicitudesArco> => ({ items: [], total: 0 }));
  consultar = vi.fn(async (): Promise<SolicitudArcoDetalle> => solicitudDetalle());
  registrar = vi.fn(async (): Promise<SolicitudArcoRegistrada> => solicitudListada());
  iniciarAtencion = vi.fn(async (): Promise<SolicitudArcoDetalle> => solicitudDetalle());
  decidir = vi.fn(async (): Promise<SolicitudArcoDetalle> => solicitudDetalle());
  marcarEjecutada = vi.fn(async (): Promise<SolicitudArcoDetalle> => solicitudDetalle());
  prorrogar = vi.fn(async (): Promise<SolicitudArcoDetalle> => solicitudDetalle());
  responder = vi.fn(async (): Promise<SolicitudArcoDetalle> => solicitudDetalle());
}
