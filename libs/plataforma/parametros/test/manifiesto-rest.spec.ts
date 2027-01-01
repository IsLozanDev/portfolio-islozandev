import { readFile } from 'node:fs/promises';
import { RegistrarDefiniciones } from '../src/application/registrar-definiciones.js';
import type { DefinicionParametro } from '../src/domain/definicion-parametro.js';
import { ValorInvalidoError } from '../src/domain/errores.js';
import { ValidadorEsquemaAjv } from '../src/infrastructure/ajv/validador-esquema.ajv.js';

// El manifiesto REST vive en seguridad (lo aplica su CLI); aquí se lee como archivo, no se importa.
const RUTA_MANIFIESTO = new URL('../../seguridad/manifiesto/rest.manifiesto.json', import.meta.url);

describe('Manifiesto REST: parámetros (specs SP-13, SP-16 y SP-18)', () => {
  const esquemas = new ValidadorEsquemaAjv();
  let definiciones: DefinicionParametro[];
  const definicion = (codigo: string): DefinicionParametro => {
    const encontrada = definiciones.find((candidata) => candidata.codigo === codigo);
    if (!encontrada) throw new Error(`Sin definición de ${codigo}`);
    return encontrada;
  };

  beforeAll(async () => {
    const manifiesto: { parametros: unknown[] } = JSON.parse(await readFile(RUTA_MANIFIESTO, 'utf8'));
    const registrar = new RegistrarDefiniciones({ transaccion: async () => Promise.reject(new Error('sin base')) }, esquemas);
    definiciones = [...registrar.validar({ productoCodigo: 'REST', parametros: manifiesto.parametros })];
  });

  it('declara moneda, delivery, exoneración de la Amazonía y emisión al cobrar, todos editables', () => {
    expect(definiciones.map(({ codigo, tipo, valorDefecto, alcanceMaximo, editable }) => [codigo, tipo, valorDefecto, alcanceMaximo, editable])).toEqual([
      ['rest.general.moneda', 'TEXTO', 'PEN', 'EMPRESA', true],
      ['rest.delivery.tarifa', 'NUMERO', 0, 'SUCURSAL', true],
      ['rest.delivery.pedido_minimo', 'NUMERO', 0, 'SUCURSAL', true],
      ['rest.delivery.radio_m', 'NUMERO', 5000, 'SUCURSAL', true],
      ['rest.impuestos.exoneracion_amazonia', 'BOOLEANO', false, 'SUCURSAL', true],
      ['rest.comprobante.emitir_al_cobrar', 'BOOLEANO', false, 'SUCURSAL', true],
    ]);
  });

  it.each([
    ['rest.general.moneda', 'USD'],
    ['rest.delivery.tarifa', 8.5],
    ['rest.delivery.pedido_minimo', 30],
    ['rest.delivery.radio_m', 30000],
  ])('%s acepta %p', (codigo, valor) => {
    expect(() => definicion(codigo).validarValor(valor, esquemas)).not.toThrow();
  });

  it.each([
    ['rest.general.moneda', 'EUR'],
    ['rest.delivery.tarifa', -1],
    ['rest.delivery.pedido_minimo', -0.01],
    ['rest.delivery.radio_m', 45000],
    ['rest.delivery.radio_m', 1500.5],
  ])('%s rechaza %p (REST-CA-185)', (codigo, valor) => {
    expect(() => definicion(codigo).validarValor(valor, esquemas)).toThrow(ValorInvalidoError);
  });
});
