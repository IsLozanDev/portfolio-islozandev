import { columnasConTotal } from '../src/domain/columna-reporte.js';
import { DefinicionReporte } from '../src/domain/definicion-reporte.js';
import { DefinicionReporteInvalidaError } from '../src/domain/errores.js';
import { COMPROBANTES_EMITIDOS, CONTEXTO_PLAT, definicionPlat } from './support/definiciones.js';

const HUELLA_SHA256 = /^[0-9a-f]{64}$/;

function detallesDe(cambios: Record<string, unknown>, contexto = CONTEXTO_PLAT): readonly string[] {
  try {
    DefinicionReporte.crear({ ...COMPROBANTES_EMITIDOS, ...cambios }, contexto);
  } catch (error) {
    if (error instanceof DefinicionReporteInvalidaError) return error.detalles;
    throw error;
  }
  throw new Error('la definición debía rechazarse');
}

describe('DefinicionReporte (TR-RF-096)', () => {
  it('lee la definición de referencia del manifiesto PLAT, con su huella', () => {
    const definicion = definicionPlat();

    expect(definicion).toMatchObject({
      codigo: 'plat.comprobantes_emitidos',
      productoCodigo: 'PLAT',
      vista: 'rep_plat.comprobantes_emitidos',
      alcance: 'SUCURSAL',
      permiso: 'plat.reporte.comprobantes_emitidos',
      datosPersonales: false,
    });
    expect(definicion.huella).toMatch(HUELLA_SHA256);
    expect(columnasConTotal(definicion).map((columna) => columna.nombre)).toEqual(['total_gravado', 'igv', 'total']);
    expect(definicion.columnasUsadas()).toEqual(expect.arrayContaining(['fecha_emision', 'moneda', 'sucursal_id', 'total']));
  });

  it('la huella no cambia al reconstituir ni con el orden de las claves; cambia con una etiqueta', () => {
    const definicion = definicionPlat();
    const desordenada = Object.fromEntries(Object.entries(COMPROBANTES_EMITIDOS).reverse());

    expect(DefinicionReporte.reconstituir(definicion).huella).toBe(definicion.huella);
    expect(DefinicionReporte.crear(desordenada, CONTEXTO_PLAT).huella).toBe(definicion.huella);
    expect(definicionPlat({ nombre: 'Comprobantes del período' }).huella).not.toBe(definicion.huella);
  });

  it('rechaza un permiso no declarado en el manifiesto', () => {
    expect(detallesDe({ permiso: 'plat.reporte.inventado' })).toEqual(['reportes.permiso: plat.reporte.inventado no está declarado en los permisos del manifiesto']);
  });

  it('rechaza un código de otro producto o mal formado, y una vista fuera de rep_<producto>', () => {
    expect(detallesDe({ codigo: 'rest.ventas', vista: 'rep_rest.ventas' })).toEqual([
      'reportes.codigo: rest.ventas no es del producto PLAT',
      'reportes.vista: rep_rest.ventas debe estar en el esquema rep_plat',
    ]);
    expect(detallesDe({ codigo: 'Plat.Ventas', vista: 'fe.comprobante.x' })).toEqual([
      'reportes.codigo: Plat.Ventas debe tener el formato producto.nombre, en minúsculas',
      'reportes.vista: fe.comprobante.x debe tener el formato esquema.vista, en minúsculas',
    ]);
  });

  it('rechaza alcance, formatos, datos personales y listas vacías inválidos', () => {
    expect(detallesDe({ alcance: 'EMPRESA', formatos: ['XLSX', 'XLSX'], datos_personales: 'no', columnas: [], orden: [] })).toEqual([
      'reportes.alcance: debe ser uno de SUCURSAL, TENANT',
      'reportes.datos_personales: debe ser true o false',
      'reportes.formatos: debe ser una lista sin repetir de XLSX, CSV, PDF',
      'reportes.columnas: debe ser un arreglo con al menos un elemento',
      'reportes.orden: debe ser un arreglo con al menos un elemento',
    ]);
  });

  it('rechaza un total en una columna que no es NUMERO ni MONEDA y nombres que no se pueden citar', () => {
    const columnas = [
      { nombre: 'serie', etiqueta: 'Serie', tipo: 'TEXTO', total: 'SUMA' },
      { nombre: 'total"; DROP TABLE x; --', etiqueta: 'Total', tipo: 'MONEDA', total: 'PROMEDIO' },
    ];
    expect(detallesDe({ columnas })).toEqual([
      'reportes.columnas[0].total: solo las columnas NUMERO y MONEDA llevan total',
      'reportes.columnas[1].nombre: debe ser un nombre en minúsculas, dígitos y guion bajo',
      'reportes.columnas[1].total: debe ser uno de SUMA',
    ]);
  });

  it('un filtro LISTA lleva opciones; los demás no; y sin nombres repetidos', () => {
    const filtros = [
      { nombre: 'moneda', etiqueta: 'Moneda', tipo: 'LISTA', obligatorio: true },
      { nombre: 'serie', etiqueta: 'Serie', tipo: 'TEXTO', obligatorio: false, opciones: ['F001'] },
      { nombre: 'serie', etiqueta: 'Serie', tipo: 'TEXTO', obligatorio: 'si' },
      'fecha',
    ];
    expect(detallesDe({ filtros })).toEqual([
      'reportes.filtros[0].opciones: un filtro LISTA lleva al menos una opción, sin repetir, de 1 a 100 caracteres',
      'reportes.filtros[1].opciones: solo un filtro LISTA lleva opciones',
      'reportes.filtros[2].obligatorio: debe ser true o false',
      'reportes.filtros[3]: debe ser un objeto',
      'reportes.filtros: serie está repetido',
    ]);
  });

  it('una entrada que no es objeto y textos vacíos o largos se rechazan', () => {
    expect(() => DefinicionReporte.crear('plat.ventas', CONTEXTO_PLAT)).toThrow(DefinicionReporteInvalidaError);
    expect(detallesDe({ nombre: ' ', descripcion: 'x'.repeat(301), orden: [{ columna: 'total', direccion: 'ARRIBA' }] })).toEqual([
      'reportes.nombre: debe ser un texto de 1 a 100 caracteres',
      'reportes.descripcion: debe ser un texto de 1 a 300 caracteres',
      'reportes.orden[0].direccion: debe ser uno de ASC, DESC',
    ]);
  });
});
