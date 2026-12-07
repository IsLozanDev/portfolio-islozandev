import { COMPROBANTE_ID, lineaDePrueba, respuestaDetalleDePrueba, SUCURSAL_ID } from '../../testing/comprobante-de-prueba';
import { aDetalleMonitor, aListadoMonitor, aTotalesPorEstado, aUrlFirmada } from './comprobante-monitor';

describe('mapeos del monitor (DTO del spec 57)', () => {
  it('aDetalleMonitor pasa a camelCase la fila, el adquirente y los intentos', () => {
    const detalle = aDetalleMonitor(respuestaDetalleDePrueba());

    expect(detalle).toMatchObject({
      id: COMPROBANTE_ID,
      numero: 'F001-00000123',
      fechaEmision: '2026-12-03',
      sucursalId: SUCURSAL_ID,
      adquirente: { tipoDocumento: 'RUC', numero: '20604455661', nombre: 'Cliente SAC' },
      modoEnvio: 'INDIVIDUAL',
      codigoRespuesta: null,
      tieneXml: true,
      tieneCdr: false,
      proximoIntentoEn: '2026-12-03T15:45:00.000Z',
      venceEnvioEn: '2026-12-06T04:59:00.000Z',
    });
    expect(detalle.intentosEnvio[1]).toEqual({
      intento: 2,
      resultado: 'ERROR_TECNICO',
      codigo: null,
      descripcion: 'HTTP 503',
      enviadoEn: '2026-12-03T15:43:00.000Z',
      duracionMs: 900,
    });
  });

  it('spec 58b: aDetalleMonitor trae las líneas con codigo null si no viene, el saldo y la tasa', () => {
    const detalle = aDetalleMonitor(respuestaDetalleDePrueba({ lineas: [lineaDePrueba({ codigo: 'SKU-1' }), lineaDePrueba({ orden: 2 })], saldo: '118.00' }));

    expect(detalle).toMatchObject({ saldo: '118.00', tasaIgv: '0.1800' });
    expect(detalle.lineas.map((linea) => linea.codigo)).toEqual(['SKU-1', null]);
    expect(detalle.lineas[1]).toEqual({
      orden: 2,
      codigo: null,
      descripcion: 'Pisco sour',
      unidad: 'NIU',
      cantidad: '5.0000',
      valorUnitario: '20.0000',
      afectacionIgv: '10',
      valorVenta: '100.00',
      igv: '18.00',
      precioUnitario: '23.6000',
    });
  });

  it('aListadoMonitor mapea cada fila y conserva el total', () => {
    const listado = aListadoMonitor({ items: [respuestaDetalleDePrueba()], total: 51 });

    expect(listado.total).toBe(51);
    expect(listado.items[0]).toMatchObject({ numero: 'F001-00000123', estado: 'PENDIENTE_ENVIO', intentos: 2, vencido: false });
  });

  it('aTotalesPorEstado completa con 0 los seis estados', () => {
    expect(aTotalesPorEstado({ RECHAZADO: 3, ACEPTADO: 120 })).toEqual({
      ACEPTADO: 120,
      ACEPTADO_CON_OBSERVACIONES: 0,
      ENVIADO: 0,
      PENDIENTE_ENVIO: 0,
      RECHAZADO: 3,
      ANULADO: 0,
    });
  });

  it('aUrlFirmada', () => {
    expect(aUrlFirmada({ url: 'https://x/firmada', expira_en: '2026-12-07T15:00:00.000Z' })).toEqual({ url: 'https://x/firmada', expiraEn: '2026-12-07T15:00:00.000Z' });
  });
});
