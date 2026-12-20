import { vi } from 'vitest';
import type { IncidenteDetalle, IncidenteListado, PaginaIncidentes } from '../lib/models/incidente';
import type { IncidentesCliente } from '../lib/services/incidentes.cliente';

const HORA = 3_600_000;

/** Fila de la lista con lo mínimo; cada prueba pisa lo que le importa. */
export function incidenteListado(cambios: Partial<IncidenteListado> = {}): IncidenteListado {
  return {
    id: 'i-1',
    codigo: 'INC-2026-0001',
    estado: 'ABIERTO',
    origen: 'MANUAL',
    fechaConocimiento: new Date('2026-10-10T14:00:00Z'),
    venceEn: new Date(new Date('2026-10-10T14:00:00Z').getTime() + 48 * HORA),
    tenantsAfectados: 1,
    creadoEn: new Date('2026-10-10T15:00:00Z'),
    ...cambios,
  };
}

export function incidenteDetalle(cambios: Partial<IncidenteDetalle> = {}): IncidenteDetalle {
  return {
    ...incidenteListado(),
    descripcion: 'Acceso indebido a la base de clientes',
    tenants: [{ id: 't-1', razonSocial: 'Sabores del Perú S.A.C.', ruc: '20123456789' }],
    categoriasDatos: ['Contacto'],
    titularesEstimados: 120,
    medidas: null,
    notificadoAnpdEn: null,
    justificacionTardia: null,
    motivoDescarte: null,
    alertas: [],
    version: 1,
    ...cambios,
  };
}

/** Doble de `IncidentesCliente` con cada método como `vi.fn`. */
export class DobleIncidentesCliente implements Pick<IncidentesCliente, keyof IncidentesCliente> {
  listar = vi.fn(async (): Promise<PaginaIncidentes> => ({ items: [], total: 0 }));
  listarActivos = vi.fn(async (): Promise<IncidenteListado[]> => []);
  consultar = vi.fn(async (): Promise<IncidenteDetalle> => incidenteDetalle());
  registrar = vi.fn(async (): Promise<IncidenteDetalle> => incidenteDetalle());
  confirmar = vi.fn(async (): Promise<IncidenteDetalle> => incidenteDetalle());
  descartar = vi.fn(async (): Promise<IncidenteDetalle> => incidenteDetalle());
  actualizarMedidas = vi.fn(async (): Promise<IncidenteDetalle> => incidenteDetalle());
  notificarAnpd = vi.fn(async (): Promise<IncidenteDetalle> => incidenteDetalle());
  cerrar = vi.fn(async (): Promise<IncidenteDetalle> => incidenteDetalle());
  descargarInforme = vi.fn(async () => ({ archivo: new Blob(), nombre: 'informe-anpd-INC-2026-0001.xlsx' }));
}
