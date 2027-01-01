import { normalizarSolicitud } from '../src/application/solicitud-emision.js';
import type { EmitirComprobanteComando } from '../src/application/ports/comprobante.port.js';
import { DatosComprobanteInvalidosError } from '../src/domain/errores.js';
import { huellaDeSolicitud } from '../src/domain/comprobante/huella-solicitud.js';

const COMANDO: EmitirComprobanteComando = {
  tipo: 'BOLETA',
  empresaId: 'empresa',
  sucursalId: 'sucursal',
  moneda: 'PEN',
  formaPago: 'CONTADO',
  lineas: [{ descripcion: 'Juane', unidad: 'ZZ', cantidad: '1', valorUnitario: '50', afectacionIgv: '20' }],
  claveIdempotencia: 'clave',
};

/** Las claves que entraban en la huella antes de SP-16. */
const HUELLA_SIN_LEYENDAS = huellaDeSolicitud({
  tipo: 'BOLETA',
  empresaId: 'empresa',
  sucursalId: 'sucursal',
  serie: null,
  moneda: 'PEN',
  formaPago: 'CONTADO',
  cuotas: [],
  adquirente: null,
  lineas: [{ codigo: null, descripcion: 'Juane', unidad: 'ZZ', cantidad: '1.0000', valorUnitario: '50.0000', afectacionIgv: '20' }],
  totalEsperado: null,
  modoEnvio: 'INDIVIDUAL',
  origen: null,
});

describe('Huella de la solicitud con leyendas (SP-16)', () => {
  it('sin leyendas conserva la huella de antes', () => {
    expect(normalizarSolicitud(COMANDO).huella).toBe(HUELLA_SIN_LEYENDAS);
    expect(normalizarSolicitud({ ...COMANDO, leyendas: [] }).huella).toBe(HUELLA_SIN_LEYENDAS);
  });

  it('con leyendas cambia, sin importar el orden en que llegan', () => {
    const enOrden = normalizarSolicitud({ ...COMANDO, leyendas: ['2001', '2002'] });
    const alReves = normalizarSolicitud({ ...COMANDO, leyendas: ['2002', '2001'] });
    expect(enOrden.huella).not.toBe(HUELLA_SIN_LEYENDAS);
    expect(alReves.huella).toBe(enOrden.huella);
    expect(alReves.leyendas).toEqual(['2001', '2002']);
  });
});

describe('Importe de la línea (SP-17)', () => {
  const conImporte = (importe: { valorUnitario?: string; precioUnitario?: string }): EmitirComprobanteComando => ({
    ...COMANDO,
    lineas: [{ descripcion: 'Juane', unidad: 'ZZ', cantidad: '1', afectacionIgv: '20', ...importe }],
  });

  it('el precio con IGV entra en la huella y no se confunde con el valor', () => {
    const conPrecio = normalizarSolicitud(conImporte({ precioUnitario: '50' }));
    expect(conPrecio.huella).not.toBe(HUELLA_SIN_LEYENDAS);
    expect(normalizarSolicitud(conImporte({ precioUnitario: '50.00' })).huella).toBe(conPrecio.huella);
    expect(normalizarSolicitud(conImporte({ valorUnitario: '50', precioUnitario: undefined })).huella).toBe(HUELLA_SIN_LEYENDAS);
  });

  it('exige uno de los dos importes, y solo uno', () => {
    expect(() => normalizarSolicitud(conImporte({}))).toThrow(DatosComprobanteInvalidosError);
    expect(() => normalizarSolicitud(conImporte({ valorUnitario: '50', precioUnitario: '59' }))).toThrow(/solo uno/);
  });
});
