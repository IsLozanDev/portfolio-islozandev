import { aIncidenteDetalle, cuerpoNotificacion, cuerpoRegistro, type IncidenteDetalleDto } from './incidente';

const DETALLE: IncidenteDetalleDto = {
  id: 'i-1',
  codigo: 'INC-2026-0001',
  estado: 'ABIERTO',
  origen: 'MANUAL',
  fecha_conocimiento: '2026-10-10T14:00:00.000Z',
  vence_en: '2026-10-12T14:00:00.000Z',
  horas_restantes: 18,
  tenants_afectados: 2,
  creado_en: '2026-10-10T15:00:00.000Z',
  descripcion: 'Acceso indebido',
  tenants_afectados_ids: ['t-1', 't-2'],
  tenants: [
    { id: 't-1', razon_social: 'Sabores del Perú S.A.C.', ruc: '20123456789' },
    { id: 't-2', razon_social: null, ruc: null },
  ],
  categorias_datos: ['Contacto'],
  titulares_estimados: 120,
  medidas: null,
  notificado_anpd_en: null,
  justificacion_tardia: null,
  motivo_descarte: null,
  alertas: [{ umbral_horas: 24, emitida_en: '2026-10-11T14:00:00.000Z' }],
  version: 3,
};

describe('mapeo de incidentes', () => {
  it('el detalle convierte fechas y tenants con razón social y RUC', () => {
    const detalle = aIncidenteDetalle(DETALLE);

    expect(detalle.venceEn?.toISOString()).toBe('2026-10-12T14:00:00.000Z');
    expect(detalle.tenants).toEqual([
      { id: 't-1', razonSocial: 'Sabores del Perú S.A.C.', ruc: '20123456789' },
      { id: 't-2', razonSocial: null, ruc: null },
    ]);
    expect(detalle.alertas).toEqual([{ umbralHoras: 24, emitidaEn: new Date('2026-10-11T14:00:00.000Z') }]);
  });

  it('la respuesta de una acción, sin tenants, se queda con los ids', () => {
    const respuestaDeAccion: IncidenteDetalleDto = { ...DETALLE, tenants: undefined };

    expect(aIncidenteDetalle(respuestaDeAccion).tenants).toEqual([
      { id: 't-1', razonSocial: null, ruc: null },
      { id: 't-2', razonSocial: null, ruc: null },
    ]);
  });

  it('los cuerpos van en snake_case con fechas ISO', () => {
    const conocido = new Date('2026-10-10T14:00:00.000Z');
    expect(
      cuerpoRegistro({ fechaConocimiento: conocido, descripcion: 'Fuga', tenantsAfectados: ['t-1'], categoriasDatos: [], titularesEstimados: null, medidas: 'Rotar claves' }),
    ).toEqual({ fecha_conocimiento: '2026-10-10T14:00:00.000Z', descripcion: 'Fuga', tenants_afectados: ['t-1'], categorias_datos: [], titulares_estimados: null, medidas: 'Rotar claves' });
    expect(cuerpoNotificacion({ notificadoEn: conocido, justificacion: null })).toEqual({ notificado_en: '2026-10-10T14:00:00.000Z', justificacion: null });
  });
});
