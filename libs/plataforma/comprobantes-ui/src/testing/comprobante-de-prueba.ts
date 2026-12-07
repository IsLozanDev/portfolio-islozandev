import type { DetalleMonitorRespuesta } from '../lib/models/comprobante-monitor';

export const COMPROBANTE_ID = '0193f3a0-0000-7000-8000-000000000501';
export const SUCURSAL_ID = '0193f3a0-0000-7000-8000-000000000601';

/** Factura pendiente de envío individual con dos intentos fallidos. */
export function respuestaDetalleDePrueba(cambios: Partial<DetalleMonitorRespuesta> = {}): DetalleMonitorRespuesta {
  return {
    id: COMPROBANTE_ID,
    tipo: '01',
    numero: 'F001-00000123',
    fecha_emision: '2026-12-03',
    sucursal_id: SUCURSAL_ID,
    adquirente: { tipo_documento: 'RUC', numero: '20604455661', nombre: 'Cliente SAC' },
    total: '236.00',
    moneda: 'PEN',
    estado: 'PENDIENTE_ENVIO',
    modo_envio: 'INDIVIDUAL',
    codigo_respuesta: null,
    descripcion_respuesta: null,
    intentos: 2,
    vencido: false,
    observaciones: [],
    respondido_en: null,
    tiene_xml: true,
    tiene_cdr: false,
    intentos_envio: [
      { intento: 1, resultado: 'ERROR_TECNICO', codigo: null, descripcion: 'Tiempo de espera agotado', enviado_en: '2026-12-03T15:42:00.000Z', duracion_ms: 30_000 },
      { intento: 2, resultado: 'ERROR_TECNICO', codigo: null, descripcion: 'HTTP 503', enviado_en: '2026-12-03T15:43:00.000Z', duracion_ms: 900 },
    ],
    proximo_intento_en: '2026-12-03T15:45:00.000Z',
    vence_envio_en: '2026-12-06T04:59:00.000Z',
    ...cambios,
  };
}
