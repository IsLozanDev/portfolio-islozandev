import type { DetalleMonitorRespuesta, LineaComprobanteRespuesta } from '../lib/models/comprobante-monitor';

export const COMPROBANTE_ID = '0193f3a0-0000-7000-8000-000000000501';
export const SUCURSAL_ID = '0193f3a0-0000-7000-8000-000000000601';

/** Gravada, de S/ 100,00 sin IGV: cinco unidades a S/ 20,00. */
export function lineaDePrueba(cambios: Partial<LineaComprobanteRespuesta> = {}): LineaComprobanteRespuesta {
  return {
    orden: 1,
    descripcion: 'Pisco sour',
    unidad: 'NIU',
    cantidad: '5.0000',
    valor_unitario: '20.0000',
    afectacion_igv: '10',
    valor_venta: '100.00',
    igv: '18.00',
    precio_unitario: '23.6000',
    ...cambios,
  };
}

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
    lineas: [lineaDePrueba({ orden: 1, descripcion: 'Menú ejecutivo', cantidad: '4.0000', valor_unitario: '25.0000' }), lineaDePrueba({ orden: 2 })],
    saldo: '236.00',
    tasa_igv: '0.1800',
    ...cambios,
  };
}
