import { lineaDePrueba, respuestaDetalleDePrueba } from '../../testing/comprobante-de-prueba';
import { aDetalleMonitor } from '../models/comprobante-monitor';
import { aCuerpoNotaCredito, type EdicionNotaCredito, type LineaMarcada } from '../models/nota-credito';
import {
  afectacionesDelOrigen,
  cantidadMaxima,
  esEmitible,
  lineasDeLaNota,
  solicitudDe,
  totalesDeNota,
  validezDe,
  valorVentaDeLinea,
} from './armar-nota-credito';

/** El origen del canvas: F001-00000098 por S/ 844,88. */
const ORIGEN = aDetalleMonitor(
  respuestaDetalleDePrueba({
    total: '844.88',
    saldo: '844.88',
    lineas: [
      lineaDePrueba({ orden: 1, codigo: 'MEN-01', descripcion: 'Menú ejecutivo', cantidad: '10.0000', valor_unitario: '25.0000', valor_venta: '250.00', igv: '45.00' }),
      lineaDePrueba({ orden: 2, descripcion: 'Pisco sour', cantidad: '8.0000', valor_unitario: '22.0000', valor_venta: '176.00', igv: '31.68' }),
      lineaDePrueba({ orden: 3, descripcion: 'Servicio de catering', unidad: 'ZZ', cantidad: '1.0000', valor_unitario: '290.0000', valor_venta: '290.00', igv: '52.20' }),
    ],
  }),
);

const marcada = (orden: number, cambios: Partial<LineaMarcada> = {}): LineaMarcada => ({ orden, cantidad: 1, descuento: '', descripcion: '', ...cambios });

function edicion(cambios: Partial<EdicionNotaCredito> = {}): EdicionNotaCredito {
  return {
    tipoNota: '07',
    motivo: 'Devolución de 2 pisco sour',
    marcadas: [],
    libre: { descripcion: '', monto: '', afectacionIgv: '10' },
    serie: null,
    ...cambios,
  };
}

describe('armar la nota de crédito (spec 58b)', () => {
  describe('líneas a enviar según la forma', () => {
    it('NC 01: sin líneas, el cuerpo no lleva `lineas`', () => {
      const solicitud = solicitudDe(edicion({ tipoNota: '01', motivo: 'Anulación de la operación' }), ORIGEN.lineas);

      expect(solicitud.lineas).toBeNull();
      expect(aCuerpoNotaCredito(solicitud)).toEqual({ tipo_nota: '01', motivo: 'Anulación de la operación' });
    });

    it('TR-RF-055: NC 07 de 2 de 8 unidades lleva esa línea con cantidad 2 y el resto del origen', () => {
      const lineas = lineasDeLaNota(edicion({ marcadas: [marcada(2, { cantidad: 2 })] }), ORIGEN.lineas);

      expect(lineas).toEqual([{ codigo: null, descripcion: 'Pisco sour', unidad: 'NIU', cantidad: '2', valorUnitario: '22.0000', afectacionIgv: '10' }]);
    });

    it('NC 07: las marcadas salen en el orden del origen aunque se marquen al revés, con el código si lo tiene', () => {
      const lineas = lineasDeLaNota(edicion({ marcadas: [marcada(2), marcada(1, { cantidad: 3 })] }), ORIGEN.lineas);

      expect(lineas?.map((linea) => [linea.codigo, linea.descripcion, linea.cantidad])).toEqual([
        ['MEN-01', 'Menú ejecutivo', '3'],
        [null, 'Pisco sour', '1'],
      ]);
    });

    it('NC 05: cantidad 1 y valor unitario igual al descuento, con la descripción y la afectación del origen', () => {
      const lineas = lineasDeLaNota(edicion({ tipoNota: '05', marcadas: [marcada(3, { descuento: '40,5' })] }), ORIGEN.lineas);

      expect(lineas).toEqual([{ codigo: null, descripcion: 'Servicio de catering', unidad: 'ZZ', cantidad: '1', valorUnitario: '40.50', afectacionIgv: '10' }]);
    });

    it('NC 03: la descripción corregida con la cantidad del origen y valor unitario 0', () => {
      const lineas = lineasDeLaNota(edicion({ tipoNota: '03', marcadas: [marcada(3, { descripcion: ' Servicio de catering para 40 personas ' })] }), ORIGEN.lineas);

      expect(lineas).toEqual([
        { codigo: null, descripcion: 'Servicio de catering para 40 personas', unidad: 'ZZ', cantidad: '1.0000', valorUnitario: '0', afectacionIgv: '10' },
      ]);
    });

    it('NC 04 (y 09): una línea ZZ de cantidad 1 con el monto escrito y la afectación elegida', () => {
      const libre = { descripcion: 'Descuento por pronto pago', monto: '50', afectacionIgv: '10' };
      const cuerpo = aCuerpoNotaCredito(solicitudDe(edicion({ tipoNota: '04', motivo: 'Descuento por pronto pago', libre }), ORIGEN.lineas));

      expect(cuerpo.lineas).toEqual([{ descripcion: 'Descuento por pronto pago', unidad: 'ZZ', cantidad: '1', valor_unitario: '50.00', afectacion_igv: '10' }]);
      expect(lineasDeLaNota(edicion({ tipoNota: '09', libre }), ORIGEN.lineas)).toHaveLength(1);
    });

    it('la serie va en el cuerpo solo si se escribió (después de SERIE_AMBIGUA); el motivo, sin espacios a los lados', () => {
      const cuerpo = aCuerpoNotaCredito(solicitudDe(edicion({ tipoNota: '01', motivo: '  Anulación  ', serie: 'FC02' }), ORIGEN.lineas));

      expect(cuerpo).toEqual({ tipo_nota: '01', motivo: 'Anulación', serie: 'FC02' });
    });
  });

  describe('totales de la vista previa', () => {
    it('TR-RF-055: NC 07 de 2 de 8 a S/ 22,00 → valor de venta 44.00, IGV 7.92 y total 51.92', () => {
      expect(totalesDeNota(edicion({ marcadas: [marcada(2, { cantidad: 2 })] }), ORIGEN)).toEqual({ valorVenta: '44.00', igv: '7.92', total: '51.92' });
    });

    it('el IGV va solo sobre la afectación 10: una línea exonerada suma su valor sin IGV', () => {
      const conExonerada = aDetalleMonitor(
        respuestaDetalleDePrueba({
          lineas: [
            lineaDePrueba({ orden: 1, cantidad: '2.0000', valor_unitario: '10.0000' }),
            lineaDePrueba({ orden: 2, afectacion_igv: '20', cantidad: '3.0000', valor_unitario: '10.0000' }),
          ],
        }),
      );

      const totales = totalesDeNota(edicion({ marcadas: [marcada(1, { cantidad: 2 }), marcada(2, { cantidad: 3 })] }), conExonerada);

      expect(totales).toEqual({ valorVenta: '50.00', igv: '3.60', total: '53.60' });
    });

    it('el IGV se redondea por línea, como el back: dos líneas de 0.25 dan 0.05 + 0.05, no 0.09', () => {
      const centavos = aDetalleMonitor(
        respuestaDetalleDePrueba({
          lineas: [lineaDePrueba({ orden: 1, cantidad: '1.0000', valor_unitario: '0.2500' }), lineaDePrueba({ orden: 2, cantidad: '1.0000', valor_unitario: '0.2500' })],
        }),
      );

      expect(totalesDeNota(edicion({ marcadas: [marcada(1), marcada(2)] }), centavos)).toEqual({ valorVenta: '0.50', igv: '0.10', total: '0.60' });
    });

    it('NC 01 repite los importes del origen; NC 03 suma 0', () => {
      expect(totalesDeNota(edicion({ tipoNota: '01' }), ORIGEN)).toEqual({ valorVenta: '716.00', igv: '128.88', total: '844.88' });
      expect(totalesDeNota(edicion({ tipoNota: '03', marcadas: [marcada(3, { descripcion: 'Otra' })] }), ORIGEN).total).toBe('0.00');
    });
  });

  describe('validez', () => {
    it('una NC 07 completa y dentro del saldo es emitible', () => {
      const validez = validezDe(edicion({ marcadas: [marcada(2, { cantidad: 2 })] }), ORIGEN);

      expect(validez).toEqual({ motivo: true, lineas: true, saldo: true });
      expect(esEmitible(validez)).toBe(true);
    });

    it.each(['07', '05', '03'] as const)('NC %s sin líneas marcadas no es emitible', (tipoNota) => {
      const validez = validezDe(edicion({ tipoNota }), ORIGEN);

      expect(validez.lineas).toBe(false);
      expect(esEmitible(validez)).toBe(false);
    });

    it('con el total por encima del saldo no es emitible: 5 menús (S/ 147,50) con S/ 120,00 de saldo', () => {
      const validez = validezDe(edicion({ marcadas: [marcada(1, { cantidad: 5 })] }), { ...ORIGEN, saldo: '120.00' });

      expect(validez).toEqual({ motivo: true, lineas: true, saldo: false });
      expect(esEmitible(validez)).toBe(false);
    });

    it.each([
      ['de 4 caracteres', 'Abcd', false],
      ['de 5 caracteres', 'Abcde', true],
      ['de 250 caracteres', 'a'.repeat(250), true],
      ['de 251 caracteres', 'a'.repeat(251), false],
      ['con 4 caracteres y espacios', '  Abcd  ', false],
    ])('motivo %s → válido %s', (_caso, motivo, valido) => {
      expect(validezDe(edicion({ motivo, marcadas: [marcada(2)] }), ORIGEN).motivo).toBe(valido);
    });

    it('NC 07: la cantidad va de 1 a las unidades del origen', () => {
      expect(cantidadMaxima(ORIGEN.lineas[1])).toBe(8);
      expect(validezDe(edicion({ marcadas: [marcada(2, { cantidad: 8 })] }), ORIGEN).lineas).toBe(true);
      expect(validezDe(edicion({ marcadas: [marcada(2, { cantidad: 9 })] }), ORIGEN).lineas).toBe(false);
      expect(validezDe(edicion({ marcadas: [marcada(2, { cantidad: 0 })] }), ORIGEN).lineas).toBe(false);
    });

    it('NC 05: el descuento es mayor que 0 y no mayor que el valor de venta de la línea', () => {
      const conDescuento = (descuento: string) => validezDe(edicion({ tipoNota: '05', marcadas: [marcada(3, { descuento })] }), ORIGEN).lineas;

      expect(conDescuento('290,00')).toBe(true);
      expect(conDescuento('290.01')).toBe(false);
      expect(conDescuento('0')).toBe(false);
      expect(conDescuento('abc')).toBe(false);
    });

    it('NC 03 pide la descripción correcta; NC 04 pide descripción y monto mayor que 0', () => {
      expect(validezDe(edicion({ tipoNota: '03', marcadas: [marcada(3, { descripcion: '  ' })] }), ORIGEN).lineas).toBe(false);
      expect(validezDe(edicion({ tipoNota: '04', libre: { descripcion: 'Pronto pago', monto: '0', afectacionIgv: '10' } }), ORIGEN).lineas).toBe(false);
      expect(validezDe(edicion({ tipoNota: '04', libre: { descripcion: '', monto: '50', afectacionIgv: '10' } }), ORIGEN).lineas).toBe(false);
      expect(validezDe(edicion({ tipoNota: '04', libre: { descripcion: 'Pronto pago', monto: '50', afectacionIgv: '10' } }), ORIGEN).lineas).toBe(true);
    });
  });

  it('valorVentaDeLinea: el del origen sin marcar; marcada, el de la nota (2 × 22 = 44.00, descuento 40.50, corrección 0.00)', () => {
    const [, pisco, catering] = ORIGEN.lineas;

    expect(valorVentaDeLinea('DEVOLUCION', pisco, undefined)).toBe('176.00');
    expect(valorVentaDeLinea('DEVOLUCION', pisco, marcada(2, { cantidad: 2 }))).toBe('44.00');
    expect(valorVentaDeLinea('DESCUENTO', catering, marcada(3, { descuento: '40,5' }))).toBe('40.50');
    expect(valorVentaDeLinea('DESCUENTO', catering, marcada(3, { descuento: 'abc' }))).toBe('0.00');
    expect(valorVentaDeLinea('CORRECCION', catering, marcada(3, { descripcion: 'Otra' }))).toBe('0.00');
  });

  it('afectacionesDelOrigen: las distintas, en el orden de sus líneas', () => {
    const mixtas = aDetalleMonitor(
      respuestaDetalleDePrueba({ lineas: [lineaDePrueba({ orden: 1, afectacion_igv: '20' }), lineaDePrueba({ orden: 2 }), lineaDePrueba({ orden: 3, afectacion_igv: '20' })] }),
    );

    expect(afectacionesDelOrigen(ORIGEN.lineas)).toEqual(['10']);
    expect(afectacionesDelOrigen(mixtas.lineas)).toEqual(['20', '10']);
  });
});
