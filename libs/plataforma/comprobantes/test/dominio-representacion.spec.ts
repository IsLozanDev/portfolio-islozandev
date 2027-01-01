import { CLIENTES_VARIOS } from '../src/domain/comprobante/adquirente.js';
import { Comprobante } from '../src/domain/comprobante/comprobante.js';
import { monto } from '../src/domain/comprobante/dinero.js';
import type { RespuestaComprobante } from '../src/domain/comprobante/respuesta-comprobante.js';
import type { EstadoComprobante } from '../src/domain/comprobante/tipo-comprobante.js';
import { ComprobanteRechazadoError, FormatoRepresentacionInvalidoError } from '../src/domain/errores.js';
import { armarRepresentacion, type EmpresaImpresa } from '../src/domain/representacion/armar-representacion.js';
import { cadenaQr } from '../src/domain/representacion/cadena-qr.js';
import { exigirFormatoRepresentacion } from '../src/domain/representacion/formato-representacion.js';
import { huellaRepresentacion } from '../src/domain/representacion/huella-representacion.js';
import { comprobante, EN_DOLARES, linea, RUC_ADQUIRENTE } from './support/comprobante-de-prueba.js';

const HASH = 'qZyB0E1Yx3cH4kq0xU1n8Yp3m6Q=';
const LOGO = Uint8Array.from([0x89, 0x50, 0x4e, 0x47]);
const EMPRESA: EmpresaImpresa = {
  ruc: '20601234561',
  razonSocial: 'RESTAURANTE EL SAZON SAC',
  nombreComercial: 'EL SAZON',
  domicilioFiscal: 'AV. LARCO 123, MIRAFLORES',
  telefono: '+51987654321',
  correo: 'ventas@elsazon.pe',
  sitioWeb: 'https://elsazon.pe',
};
const SIN_LEYENDA = { leyendaPie: null };

/** S/ 100,00 de valor de venta gravado: total S/ 118,00. */
function boletaClientesVarios(numero = 125): Comprobante {
  return comprobante({ tipo: 'BOLETA', serie: 'B002', adquirente: null, lineas: [linea('1', '100')] }, numero);
}

/** El estado y la respuesta que el 52 deja (o la baja del 55), sin pasar por las transiciones del agregado. */
function conEstado(original: Comprobante, estado: EstadoComprobante, hash: string | null = null): Comprobante {
  const respuesta: RespuestaComprobante | null =
    hash === null
      ? null
      : { resultado: 'ACEPTADO', codigo: '0', descripcion: null, observaciones: [], hash, xmlArchivoId: null, cdrArchivoId: null, respondidoEn: new Date() };
  return Comprobante.reconstituir({ ...original.datos, estado, respuesta });
}

describe('Cadena del QR (TR-RF-061)', () => {
  it('lleva los 10 campos en orden separados por |', () => {
    const representacion = armarRepresentacion(conEstado(comprobante({}, 123), 'ACEPTADO', HASH), EMPRESA, SIN_LEYENDA, '6', null);

    expect(representacion.cadenaQr).toBe(`20601234561|01|F001|00000123|18.00|118.00|2026-11-24|6|${RUC_ADQUIRENTE}|${HASH}`);
    expect(representacion.cadenaQr.split('|')).toHaveLength(10);
  });

  it('clientes varios: tipo y número de documento vacíos', () => {
    const representacion = armarRepresentacion(boletaClientesVarios(), EMPRESA, SIN_LEYENDA, '0', null);

    expect(representacion.cadenaQr).toBe('20601234561|03|B002|00000125|18.00|118.00|2026-11-24|||');
  });

  it('sin hash todavía: el último campo vacío', () => {
    const cadena = cadenaQr({
      ruc: '20601234561',
      tipo: '03',
      serie: 'B002',
      numero: '00000125',
      igv: '18.00',
      total: '118.00',
      fechaEmision: '2026-11-25',
      tipoDocumentoAdquirente: 'DNI',
      tipoDocumentoSunatAdquirente: '1',
      numeroDocumentoAdquirente: '45781236',
      hash: null,
    });

    expect(cadena).toBe('20601234561|03|B002|00000125|18.00|118.00|2026-11-25|1|45781236|');
  });
});

describe('Representación impresa', () => {
  it('S/ 118,00 → «SON: CIENTO DIECIOCHO CON 00/100 SOLES» primero, y las leyendas de SUNAT en orden', () => {
    const representacion = armarRepresentacion(boletaClientesVarios(), EMPRESA, SIN_LEYENDA, '0', null);

    expect(representacion.leyendas).toEqual([
      'SON: CIENTO DIECIOCHO CON 00/100 SOLES',
      'Representación impresa de la boleta de venta electrónica',
      'Consulte su comprobante en www.sunat.gob.pe',
    ]);
  });

  it('SP-16: la leyenda de la Amazonía va después del monto en letras', () => {
    const exonerada = comprobante({ lineas: [linea('1', '50', 'EXONERADO')], leyendas: ['2002'] });
    expect(armarRepresentacion(exonerada, EMPRESA, { leyendaPie: null }, '6', null).leyendas[1]).toBe(
      'SERVICIOS PRESTADOS EN LA AMAZONÍA REGIÓN SELVA PARA SER CONSUMIDOS EN LA MISMA',
    );
  });

  it('la leyenda del pie del emisor va al final si existe', () => {
    const representacion = armarRepresentacion(comprobante(), EMPRESA, { leyendaPie: 'Gracias por su preferencia' }, '6', null);

    expect(representacion.leyendas).toEqual([
      'SON: CIENTO DIECIOCHO CON 00/100 SOLES',
      'Representación impresa de la factura electrónica',
      'Consulte su comprobante en www.sunat.gob.pe',
      'Gracias por su preferencia',
    ]);
  });

  it('arma título, serie y número, fecha, adquirente, líneas y totales listos para dibujar', () => {
    const representacion = armarRepresentacion(comprobante({}, 123), EMPRESA, SIN_LEYENDA, '6', null);

    expect(representacion).toMatchObject({
      titulo: 'FACTURA ELECTRÓNICA',
      serieNumero: 'F001-00000123',
      fechaEmision: '24/11/2026',
      moneda: 'SOLES',
      formaPago: 'Contado',
      adquirente: { nombre: 'CLIENTE SAC', documento: `RUC ${RUC_ADQUIRENTE}` },
      cuotas: [],
      hash: null,
      marcaAgua: null,
    });
    expect(representacion.lineas).toEqual([
      { cantidad: '1', unidad: 'NIU', codigo: 'P-1', descripcion: 'Lomo saltado', precioUnitario: '70.80', importe: '70.80' },
      { cantidad: '4', unidad: 'NIU', codigo: 'P-1', descripcion: 'Lomo saltado', precioUnitario: '11.80', importe: '47.20' },
    ]);
    expect(representacion.totales).toEqual([
      { etiqueta: 'OP. GRAVADA', importe: 'S/ 100.00' },
      { etiqueta: 'IGV 18%', importe: 'S/ 18.00' },
      { etiqueta: 'IMPORTE TOTAL', importe: 'S/ 118.00' },
    ]);
  });

  it('muestra las operaciones exoneradas e inafectas solo si tienen importe', () => {
    const mixto = comprobante({ lineas: [linea('1', '100'), linea('2.5', '10', 'EXONERADO')] });

    const etiquetas = armarRepresentacion(mixto, EMPRESA, SIN_LEYENDA, '6', null).totales.map((fila) => fila.etiqueta);

    expect(etiquetas).toEqual(['OP. GRAVADA', 'OP. EXONERADA', 'IGV 18%', 'IMPORTE TOTAL']);
  });

  it('clientes varios: sin documento impreso', () => {
    const representacion = armarRepresentacion(boletaClientesVarios(), EMPRESA, SIN_LEYENDA, '0', null);

    expect(representacion.adquirente).toEqual({ nombre: CLIENTES_VARIOS.nombre, documento: null });
    expect(representacion.titulo).toBe('BOLETA DE VENTA ELECTRÓNICA');
  });

  it('crédito: las cuotas con número, monto y fecha', () => {
    const credito = comprobante({
      formaPago: 'CREDITO',
      cuotas: [
        { numero: 1, monto: monto('50', 'monto'), fechaVencimiento: '2026-12-24' },
        { numero: 2, monto: monto('68', 'monto'), fechaVencimiento: '2027-01-24' },
      ],
    });

    const representacion = armarRepresentacion(credito, EMPRESA, SIN_LEYENDA, '6', null);

    expect(representacion.formaPago).toBe('Crédito');
    expect(representacion.cuotas).toEqual([
      { numero: 'Cuota 001', monto: 'S/ 50.00', fechaVencimiento: '24/12/2026' },
      { numero: 'Cuota 002', monto: 'S/ 68.00', fechaVencimiento: '24/01/2027' },
    ]);
  });

  it('en dólares: símbolo US$ y la leyenda en DÓLARES AMERICANOS', () => {
    const representacion = armarRepresentacion(comprobante(EN_DOLARES), EMPRESA, SIN_LEYENDA, '6', null);

    expect(representacion.moneda).toBe('DÓLARES AMERICANOS');
    expect(representacion.totales.at(-1)).toEqual({ etiqueta: 'IMPORTE TOTAL', importe: 'US$ 118.00' });
    expect(representacion.leyendas[0]).toBe('SON: CIENTO DIECIOCHO CON 00/100 DÓLARES AMERICANOS');
  });
});

describe('Emisor impreso (spec 17d, TR-CA-156)', () => {
  it('con logo: lo lleva, y el nombre queda para cuando no se pueda dibujar', () => {
    const { emisor } = armarRepresentacion(comprobante(), EMPRESA, SIN_LEYENDA, '6', LOGO);

    expect(emisor.logo).toBe(LOGO);
    expect(emisor.nombreEnLugarDelLogo).toBe('EL SAZON');
  });

  it('sin logo → el nombre comercial; sin éste → la razón social', () => {
    const conNombre = armarRepresentacion(comprobante(), EMPRESA, SIN_LEYENDA, '6', null).emisor;
    const sinNombre = armarRepresentacion(comprobante(), { ...EMPRESA, nombreComercial: null }, SIN_LEYENDA, '6', null).emisor;

    expect(conNombre.nombreEnLugarDelLogo).toBe('EL SAZON');
    expect(sinNombre.nombreEnLugarDelLogo).toBe('RESTAURANTE EL SAZON SAC');
  });

  it('teléfono con el formato de ORG; correo y web tal cual; sin ellos quedan en null', () => {
    const completo = armarRepresentacion(comprobante(), EMPRESA, SIN_LEYENDA, '6', null).emisor;
    const fijo = armarRepresentacion(comprobante(), { ...EMPRESA, telefono: '+5115550101' }, SIN_LEYENDA, '6', null).emisor;
    const sinContacto = armarRepresentacion(comprobante(), { ...EMPRESA, telefono: null, correo: null, sitioWeb: null }, SIN_LEYENDA, '6', null).emisor;

    expect(completo).toMatchObject({ telefono: '987 654 321', correo: 'ventas@elsazon.pe', sitioWeb: 'https://elsazon.pe' });
    expect(fijo.telefono).toBe('(01) 555-0101');
    expect(sinContacto).toMatchObject({ telefono: null, correo: null, sitioWeb: null });
  });
});

describe('Estados que se imprimen', () => {
  it('ACEPTADO lleva el hash del 52', () => {
    const representacion = armarRepresentacion(conEstado(comprobante(), 'ACEPTADO', HASH), EMPRESA, SIN_LEYENDA, '6', null);

    expect(representacion.hash).toBe(HASH);
    expect(representacion.marcaAgua).toBeNull();
  });

  it('ANULADO lleva la marca de agua', () => {
    const representacion = armarRepresentacion(conEstado(comprobante(), 'ANULADO', HASH), EMPRESA, SIN_LEYENDA, '6', null);

    expect(representacion.marcaAgua).toBe('ANULADO');
  });

  it('RECHAZADO → ComprobanteRechazadoError (409)', () => {
    expect(() => armarRepresentacion(conEstado(comprobante(), 'RECHAZADO'), EMPRESA, SIN_LEYENDA, '6', null)).toThrow(ComprobanteRechazadoError);
  });
});

describe('Huella de la representación', () => {
  it('es SHA-256 en hexadecimal', () => {
    expect(huellaRepresentacion('PENDIENTE_ENVIO', null)).toMatch(/^[0-9a-f]{64}$/);
  });

  it('PENDIENTE_ENVIO y ENVIADO se imprimen igual: misma huella', () => {
    expect(huellaRepresentacion('ENVIADO', null)).toBe(huellaRepresentacion('PENDIENTE_ENVIO', null));
  });

  it('cambia al llegar el hash y al quedar ANULADO', () => {
    const sinRespuesta = huellaRepresentacion('PENDIENTE_ENVIO', null);
    const aceptado = huellaRepresentacion('ACEPTADO', HASH);

    expect(aceptado).not.toBe(sinRespuesta);
    expect(huellaRepresentacion('ANULADO', HASH)).not.toBe(aceptado);
  });
});

describe('Formato de la representación', () => {
  it('acepta A4 y TICKET80; otro → FormatoRepresentacionInvalidoError (400)', () => {
    expect(exigirFormatoRepresentacion('A4')).toBe('A4');
    expect(exigirFormatoRepresentacion('TICKET80')).toBe('TICKET80');
    expect(() => exigirFormatoRepresentacion('A5')).toThrow(FormatoRepresentacionInvalidoError);
  });
});
